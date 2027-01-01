// tests/unit/security-invariants.test.ts
// Reproducible unit test suite verifying core security, RBAC, scheduling,
// bot state persistence/retry semantics, audit redaction, and rate limiting.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isTestLoginEnabled, listPublicTestAccountsForUi } from '../../src/lib/auth/test-accounts'
import {
  canActorGrantRole,
  canActorManageMember,
  canViewAuditEventForMember,
  isBranchScopedMember,
  resolveEffectiveBranchScope,
  strictBranchMatch,
} from '../../src/lib/auth/capabilities'
import { canEditNote } from '../../src/lib/notes/repository'
import { recordBusinessAuditLog } from '../../src/lib/audit/repository'
import {
  buildBookingResourceLockKeys,
  withBookingResourceLocks,
} from '../../src/lib/bookings/store'
import { validateBookingWindowAndAvailability } from '../../src/lib/scheduling/slots'
import {
  clearBotStateMemory,
  consumeTelegramLinkCode,
  isWebhookEventProcessed,
  markWebhookEventProcessed,
  storeTelegramLinkCode,
} from '../../src/lib/bots/state'
import {
  handleTelegramUpdate,
  issueTelegramLinkCode,
} from '../../src/lib/bots/telegram'
import { handleInstagramWebhook } from '../../src/lib/bots/instagram'
import { getClientIp, rateLimitAsync, sanitizeIp } from '../../src/lib/security/rate-limit'

describe('C2 — Test login lockdown & password removal', () => {
  it('always disables test login in production and requires ALLOW_TEST_ACCOUNTS=1 otherwise', () => {
    const prevEnv = process.env.NODE_ENV
    const prevAllow = process.env.ALLOW_TEST_ACCOUNTS
    try {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
      process.env.ALLOW_TEST_ACCOUNTS = '1'
      assert.equal(isTestLoginEnabled(), false)

      ;(process.env as Record<string, string | undefined>).NODE_ENV = 'development'
      delete process.env.ALLOW_TEST_ACCOUNTS
      assert.equal(isTestLoginEnabled(), false)

      process.env.ALLOW_TEST_ACCOUNTS = '1'
      assert.equal(isTestLoginEnabled(), true)

      for (const account of listPublicTestAccountsForUi()) {
        assert.equal('password' in account, false)
      }
    } finally {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
      if (prevAllow === undefined) delete process.env.ALLOW_TEST_ACCOUNTS
      else process.env.ALLOW_TEST_ACCOUNTS = prevAllow
    }
  })
})

describe('H7 — Strict branch scoping & RBAC null-branch lockdown', () => {
  const owner = { id: 'm0', userId: 'u0', businessId: 'b1', role: 'OWNER' as const, branchId: null, isActive: true }
  const bmNoBranch = { id: 'm1', userId: 'u1', businessId: 'b1', role: 'BRANCH_MANAGER' as const, branchId: null, isActive: true }
  const bmBranchA = { id: 'm2', userId: 'u2', businessId: 'b1', role: 'BRANCH_MANAGER' as const, branchId: 'br-a', isActive: true }
  const opNoBranch = { id: 'm3', userId: 'u3', businessId: 'b1', role: 'OPERATOR' as const, branchId: null, isActive: true }
  const staffNoBranch = { id: 'm4', userId: 'u4', businessId: 'b1', role: 'STAFF' as const, branchId: null, isActive: true }

  it('never treats null === null as matching branch for branch-scoped actors', () => {
    assert.equal(strictBranchMatch(bmNoBranch, null), false)
    assert.equal(strictBranchMatch(opNoBranch, null), false)
    assert.equal(strictBranchMatch(bmBranchA, null), false)
    assert.equal(strictBranchMatch(bmBranchA, 'br-b'), false)
    assert.equal(strictBranchMatch(bmBranchA, 'br-a'), true)
    assert.equal(strictBranchMatch(owner, null), true)
  })

  it('requires branchId when granting BRANCH_MANAGER or OPERATOR', () => {
    assert.equal(isBranchScopedMember(bmNoBranch), true)
    assert.equal(isBranchScopedMember(opNoBranch), true)
    assert.equal(resolveEffectiveBranchScope(bmNoBranch).allowed, false)
    assert.equal(resolveEffectiveBranchScope(opNoBranch).allowed, false)

    assert.equal(canActorGrantRole({ actor: owner, targetRole: 'BRANCH_MANAGER', targetBranchId: null }).allowed, false)
    assert.equal(canActorGrantRole({ actor: owner, targetRole: 'OPERATOR', targetBranchId: null }).allowed, false)
    assert.equal(canActorGrantRole({ actor: owner, targetRole: 'BRANCH_MANAGER', targetBranchId: 'br-a' }).allowed, true)
    assert.equal(canActorGrantRole({ actor: owner, targetRole: 'OPERATOR', targetBranchId: 'br-a' }).allowed, true)
  })

  it('blocks branchless manager from managing branchless staff', () => {
    assert.equal(canActorManageMember({ actor: bmNoBranch, target: staffNoBranch }).allowed, false)
    assert.equal(canActorManageMember({ actor: bmBranchA, target: staffNoBranch }).allowed, false)
  })

  it('scopes operational audit visibility by branch for BRANCH_MANAGER and OPERATOR', () => {
    assert.equal(
      canViewAuditEventForMember(bmBranchA, {
        action: 'RESERVATION_CREATED',
        entityType: 'BOOKING',
        actorUserId: 'other',
        branchId: 'br-b',
      }),
      false,
    )
    assert.equal(
      canViewAuditEventForMember(bmBranchA, {
        action: 'RESERVATION_CREATED',
        entityType: 'BOOKING',
        actorUserId: 'other',
        branchId: 'br-a',
      }),
      true,
    )
    assert.equal(
      canViewAuditEventForMember(bmBranchA, {
        action: 'INVITATION_CREATED',
        entityType: 'INVITATION',
        actorUserId: 'u2',
        branchId: 'br-a',
      }),
      true,
    )
    assert.equal(
      canViewAuditEventForMember(bmBranchA, {
        action: 'INVITATION_CREATED',
        entityType: 'INVITATION',
        actorUserId: 'other',
        branchId: 'br-a',
      }),
      false,
    )
  })
})

describe('M1 — Operator note edit isolation', () => {
  it('allows OPERATOR to edit only own BUSINESS_STAFF notes', () => {
    const op = { id: 'op-1', role: 'OPERATOR' as const } as Parameters<typeof canEditNote>[1]
    assert.equal(
      canEditNote({ visibility: 'BUSINESS_STAFF', authorMemberId: 'op-1' }, op),
      true,
    )
    assert.equal(
      canEditNote({ visibility: 'BUSINESS_STAFF', authorMemberId: 'other' }, op),
      false,
    )
    assert.equal(
      canEditNote({ visibility: 'AUTHOR_ONLY', authorMemberId: 'op-1' }, op),
      false,
    )
  })
})

describe('H1 & H2 — Availability validation & resource-level lock serialization', () => {
  it('rejects past dates, insufficient lead time, and out-of-hours times', async () => {
    const past = await validateBookingWindowAndAvailability({
      hostId: 'host-unit-1',
      eventTypeId: 'evt-unit-1',
      start: new Date('2020-01-01T07:00:00.000Z'),
      durationMinutes: 30,
    })
    assert.equal(past.ok, false)

    // Friday 2028-01-07 10:00 Tehran (06:30 UTC) — default closed day
    const friday = await validateBookingWindowAndAvailability({
      hostId: 'host-unit-2',
      eventTypeId: 'evt-unit-2',
      start: new Date('2028-01-07T06:30:00.000Z'),
      durationMinutes: 30,
      timeZone: 'Asia/Tehran',
    })
    assert.equal(friday.ok, false)

    // Wednesday 2028-01-05 22:00 Tehran (18:30 UTC) — outside 09:00-17:00 default hours
    const afterHours = await validateBookingWindowAndAvailability({
      hostId: 'host-unit-3',
      eventTypeId: 'evt-unit-3',
      start: new Date('2028-01-05T18:30:00.000Z'),
      durationMinutes: 30,
      timeZone: 'Asia/Tehran',
    })
    assert.equal(afterHours.ok, false)

    // Wednesday 2028-01-05 10:00 Tehran (06:30 UTC) — valid inside 09:00-17:00
    const valid = await validateBookingWindowAndAvailability({
      hostId: 'host-unit-4',
      eventTypeId: 'evt-unit-4',
      start: new Date('2028-01-05T06:30:00.000Z'),
      durationMinutes: 30,
      timeZone: 'Asia/Tehran',
    })
    assert.equal(valid.ok, true)
    if (valid.ok) {
      assert.equal(valid.end.getTime() - valid.start.getTime(), 30 * 60_000)
    }
  })

  it('produces sorted resource lock keys shared across overlapping times & services', async () => {
    const k1 = buildBookingResourceLockKeys({ eventTypeId: 'svc-a', staffIds: ['staff-1'] })
    const k2 = buildBookingResourceLockKeys({ eventTypeId: 'svc-b', staffIds: ['staff-1'] })
    assert.ok(k1.includes('booking:staff:staff-1'))
    assert.ok(k2.includes('booking:staff:staff-1'))

    const events: string[] = []
    await Promise.all([
      withBookingResourceLocks(k1, async () => {
        events.push('enter-1')
        await new Promise((r) => setTimeout(r, 25))
        events.push('exit-1')
      }),
      withBookingResourceLocks(k2, async () => {
        events.push('enter-2')
        await new Promise((r) => setTimeout(r, 5))
        events.push('exit-2')
      }),
    ])
    // Because both share booking:staff:staff-1, execution MUST be strictly serialized
    assert.deepEqual(events, ['enter-1', 'exit-1', 'enter-2', 'exit-2'])
  })
})

describe('C1 & Bot state — Single-use link codes & mark-after-success dedupe', () => {
  it('revokes prior codes, consumes single-use, and deduplicates processed events only', async () => {
    clearBotStateMemory()
    await storeTelegramLinkCode('usr-1', 'hash-old', 60_000)
    await storeTelegramLinkCode('usr-1', 'hash-new', 60_000)
    assert.equal(await consumeTelegramLinkCode('hash-old'), null)
    assert.equal(await consumeTelegramLinkCode('hash-new'), 'usr-1')
    assert.equal(await consumeTelegramLinkCode('hash-new'), null)

    assert.equal(await isWebhookEventProcessed('telegram', 'upd-1'), false)
    await markWebhookEventProcessed('telegram', 'upd-1', 60_000)
    assert.equal(await isWebhookEventProcessed('telegram', 'upd-1'), true)

    const rawLink = await handleTelegramUpdate(
      { update_id: 770001, message: { chat: { id: 12345 }, text: '/link 09127778899' } },
      'http://localhost:3000',
    )
    assert.ok(rawLink.text.includes('غیرفعال'))

    const issued = await issueTelegramLinkCode('usr-missing-c1')
    assert.match(issued.linkCode, /^[A-F0-9]{12}$/)

    const ig1 = await handleInstagramWebhook(
      { entry: [{ messaging: [{ sender: { id: 'psid-1' }, message: { mid: 'mid-unit-1', text: '/help' } }] }] },
      'http://localhost:3000',
    )
    const ig2 = await handleInstagramWebhook(
      { entry: [{ messaging: [{ sender: { id: 'psid-1' }, message: { mid: 'mid-unit-1', text: '/help' } }] }] },
      'http://localhost:3000',
    )
    assert.equal(ig1.length, 1)
    assert.equal(ig2.length, 0)
  })
})

describe('M2 — Recursive audit metadata redaction', () => {
  it('strips nested secrets/tokens/OTPs/intake answers while keeping safe keys', async () => {
    const entry = await recordBusinessAuditLog({
      businessId: 'biz-unit-redact',
      branchId: 'br-1',
      actorUserId: 'u0',
      actorRole: 'OWNER',
      action: 'SERVICE_UPDATED',
      entityType: 'SERVICE',
      entityId: 's1',
      summaryFa: 'unit redaction test',
      metadata: {
        safeKey: 'visible',
        nested: { apiToken: 'secret123', userOtp: '999999', intakeAnswer: 'private', keep: 'ok' },
      },
    })
    assert.ok(entry)
    assert.equal(entry.branchId, 'br-1')
    const json = JSON.stringify(entry.metadata ?? {})
    assert.ok(!json.includes('secret123'))
    assert.ok(!json.includes('999999'))
    assert.ok(!json.includes('private'))
    assert.ok(json.includes('visible') && json.includes('ok'))
  })
})

describe('H3 — IP sanitization & async rate limiter', () => {
  it('sanitizes malformed forwarded headers and enforces quota', async () => {
    assert.equal(sanitizeIp('198.51.100.7'), '198.51.100.7')
    assert.equal(sanitizeIp('not-an-ip; drop table'), null)
    const req = new Request('http://localhost/api/test', {
      headers: { 'x-forwarded-for': 'evil, 203.0.113.5, 10.0.0.1' },
    })
    assert.equal(getClientIp(req), '10.0.0.1')

    const prevHops = process.env.TRUSTED_PROXY_HOPS
    process.env.TRUSTED_PROXY_HOPS = '2'
    try {
      assert.equal(getClientIp(req), '203.0.113.5')
    } finally {
      if (prevHops === undefined) delete process.env.TRUSTED_PROXY_HOPS
      else process.env.TRUSTED_PROXY_HOPS = prevHops
    }

    const key = `unit-rl-${Date.now()}`
    const r1 = await rateLimitAsync(key, { max: 2, windowMs: 10_000 })
    const r2 = await rateLimitAsync(key, { max: 2, windowMs: 10_000 })
    const r3 = await rateLimitAsync(key, { max: 2, windowMs: 10_000 })
    assert.equal(r1.allowed, true)
    assert.equal(r2.allowed, true)
    assert.equal(r3.allowed, false)
  })
})

describe('Vertical workflows — Private passcode & BusyTime holiday blocking', () => {
  it('hashes and verifies private business passcodes without storing plaintext', async () => {
    const { hashAccessPasscode, verifyAccessPasscode } = await import('@/lib/tenants/passcode')
    const hash = hashAccessPasscode('exec-2027')
    assert.notEqual(hash, 'exec-2027')
    assert.equal(hash.includes(':'), true)
    assert.equal(verifyAccessPasscode('exec-2027', hash), true)
    assert.equal(verifyAccessPasscode('wrong-pass', hash), false)
    assert.equal(verifyAccessPasscode(null, hash), false)
  })

  it('blocks slots overlapping holiday or staff leave BusyTime records', async () => {
    const { isIntervalBlockedByBusyTimes } = await import('@/lib/availability/busy-times')
    const blocks = [
      {
        id: 'b1',
        userId: 'u1',
        businessId: 'biz1',
        branchId: null,
        memberId: 'm1',
        startAt: new Date('2027-01-10T06:30:00Z'),
        endAt: new Date('2027-01-10T10:30:00Z'),
        reason: 'مرخصی',
        isFullDay: false,
      },
    ]
    assert.equal(
      isIntervalBlockedByBusyTimes(
        blocks,
        new Date('2027-01-10T07:00:00Z'),
        new Date('2027-01-10T07:30:00Z'),
        { memberId: 'm1' },
      ),
      true,
    )
    assert.equal(
      isIntervalBlockedByBusyTimes(
        blocks,
        new Date('2027-01-10T07:00:00Z'),
        new Date('2027-01-10T07:30:00Z'),
        { memberId: 'm2' },
      ),
      false,
    )
  })
})
