// tests/e2e/p5-multi-business-rbac-invitations.spec.ts
// End-to-end verification for:
// 1) Multi-business workspace switching & portfolio rollup ("همهٔ کسب‌وکارهای من")
// 2) Multi-admin / co-owner governance (grant ceiling, escalation denial audit log,
//    last-owner protection, peer-admin protection, atomic ownership transfer)
// 3) Dedicated OPERATOR role allow/deny RBAC matrix + branch scoping + instant deactivation
// 4) Verified BusinessInvitation lifecycle (PENDING -> ACCEPTED / REVOKED, duplicate check)
import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

const preinstalledHeadless =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'
if (fs.existsSync(preinstalledHeadless)) {
  test.use({ video: 'off', launchOptions: { executablePath: preinstalledHeadless } })
}

test.describe('Phase P5 — Multi-Business, Multi-Admin, Operator RBAC & Verified Invitations', () => {
  test('Multi-business owner can switch workspaces and view portfolio rollup summary', async ({
    page,
  }) => {
    // Sign in as seeded salon owner (آرش رضایی — owns barbershop-farsi & niavaran-style-lab)
    await signInViaApi(page, '۰۹۱۲۱۱۱۲۲۳۳')

    const bizRes = await page.request.get('/api/v1/businesses')
    expect(bizRes.ok()).toBe(true)
    const { businesses } = await bizRes.json()
    expect(Array.isArray(businesses)).toBe(true)
    expect(businesses.length).toBeGreaterThanOrEqual(2)

    const slugs = businesses.map((b: { slug: string }) => b.slug)
    expect(slugs).toContain('barbershop-farsi')
    expect(slugs).toContain('niavaran-style-lab')

    const summaryRes = await page.request.get('/api/v1/businesses/summary')
    expect(summaryRes.ok()).toBe(true)
    const summaryData = await summaryRes.json()
    expect(Array.isArray(summaryData.summaries)).toBe(true)
    expect(summaryData.summaries.length).toBeGreaterThanOrEqual(2)

    const fereshteh = businesses.find((b: { slug: string }) => b.slug === 'barbershop-farsi')
    const niavaran = businesses.find((b: { slug: string }) => b.slug === 'niavaran-style-lab')
    expect(fereshteh).toBeTruthy()
    expect(niavaran).toBeTruthy()

    await page.goto('/dashboard')
    await expect(page.locator('body')).toContainText(fereshteh.name)

    // Switch workspace via sidebar switcher dropdown
    const desktopSwitcher = page.locator('[data-testid="workspace-switcher-btn"]')
    await expect(desktopSwitcher).toBeVisible()
    await desktopSwitcher.click()
    await page.locator(`[data-testid="workspace-option-${niavaran.id}"]`).click()
    await expect(desktopSwitcher).toContainText(niavaran.name)

    // Toggle "همهٔ کسب‌وکارهای من" portfolio mode
    await desktopSwitcher.click()
    await page
      .locator('[data-testid="workspace-switcher-menu"] button', {
        hasText: 'همهٔ کسب‌وکارهای من',
      })
      .click()
    await expect(page.locator('[data-testid="multi-business-rollup"]')).toBeVisible()
    await expect(page.locator('[data-testid="multi-business-rollup"]')).toContainText(fereshteh.name)
    await expect(page.locator('[data-testid="multi-business-rollup"]')).toContainText(niavaran.name)
  })

  test('Enforces multi-admin governance, escalation denial audit logs, last-owner lock, and atomic ownership transfer', async ({
    page,
    browser,
  }) => {
    const ownerPhone = uniquePhone('p5own')
    const coAdminPhone = uniquePhone('p5adm')
    const managerPhone = uniquePhone('p5mgr')
    const ts = Date.now().toString().slice(-6)

    // 1. Owner creates a fresh multi-branch business
    await signInViaApi(page, ownerPhone)
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'مرکز حکمرانی تست',
        slug: `gov-biz-${ts}`,
        categoryId: 'clinic',
        city: 'تهران',
        isPublic: false,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches, staff: ownerMember } = await bizRes.json()

    // 2. Last-owner lock: sole OWNER cannot demote or deactivate self
    const selfDemote = await page.request.patch(
      `/api/v1/businesses/${business.id}/staff/${ownerMember.id}`,
      { data: { role: 'ADMIN' } },
    )
    expect(selfDemote.status()).toBe(409)

    const selfDeactivate = await page.request.patch(
      `/api/v1/businesses/${business.id}/staff/${ownerMember.id}`,
      { data: { isActive: false } },
    )
    expect([403, 409]).toContain(selfDeactivate.status())

    // 3. Invite & accept co-admin and branch manager
    const invAdminRes = await page.request.post(`/api/v1/businesses/${business.id}/invitations`, {
      data: {
        phoneNumber: coAdminPhone,
        displayName: 'مدیر همکار تست',
        role: 'ADMIN',
        branchId: null,
        isBookable: false,
      },
    })
    expect(invAdminRes.status()).toBe(201)
    const { invitation: adminInvite } = await invAdminRes.json()

    // Duplicate PENDING invite for same phone should fail with 409
    const dupInv = await page.request.post(`/api/v1/businesses/${business.id}/invitations`, {
      data: {
        phoneNumber: coAdminPhone,
        displayName: 'مدیر همکار تکراری',
        role: 'ADMIN',
        branchId: null,
        isBookable: false,
      },
    })
    expect(dupInv.status()).toBe(409)

    const invMgrRes = await page.request.post(`/api/v1/businesses/${business.id}/invitations`, {
      data: {
        phoneNumber: managerPhone,
        displayName: 'مدیر شعبه تست',
        role: 'BRANCH_MANAGER',
        branchId: branches[0].id,
        isBookable: false,
      },
    })
    expect(invMgrRes.status()).toBe(201)
    const { invitation: mgrInvite } = await invMgrRes.json()

    // Co-admin accepts invitation
    const coAdminCtx = await browser.newContext()
    const coAdminPage = await coAdminCtx.newPage()
    let coAdminMemberId = ''
    try {
      await signInViaApi(coAdminPage, coAdminPhone)
      const mineRes = await coAdminPage.request.get('/api/v1/invitations/mine')
      expect(mineRes.ok()).toBe(true)
      const mineJson = await mineRes.json()
      expect(mineJson.invitations.some((i: { id: string }) => i.id === adminInvite.id)).toBe(true)

      const acceptRes = await coAdminPage.request.post(
        `/api/v1/invitations/${adminInvite.id}/respond`,
        { data: { decision: 'ACCEPT' } },
      )
      expect(acceptRes.ok()).toBe(true)
      const acceptJson = await acceptRes.json()
      coAdminMemberId = acceptJson.member.id
      expect(acceptJson.member.role).toBe('ADMIN')

      // Co-admin CANNOT modify or demote the OWNER
      const badOwnerEdit = await coAdminPage.request.patch(
        `/api/v1/businesses/${business.id}/staff/${ownerMember.id}`,
        { data: { role: 'STAFF' } },
      )
      expect(badOwnerEdit.status()).toBe(403)

      // Co-admin (non-OWNER) CANNOT use legacy direct-add POST /staff endpoint (H8)
      const legacyBypass = await coAdminPage.request.post(
        `/api/v1/businesses/${business.id}/staff`,
        {
          data: {
            displayName: 'تلاش دور زدن دعوت‌نامه',
            phoneNumber: uniquePhone('p5byp'),
            role: 'STAFF',
          },
        },
      )
      expect(legacyBypass.status()).toBe(403)
    } finally {
      await coAdminCtx.close()
    }

    // Branch manager accepts invitation and tries privilege escalation
    const mgrCtx = await browser.newContext()
    const mgrPage = await mgrCtx.newPage()
    try {
      await signInViaApi(mgrPage, managerPhone)
      const acceptMgr = await mgrPage.request.post(
        `/api/v1/invitations/${mgrInvite.id}/respond`,
        { data: { decision: 'ACCEPT' } },
      )
      expect(acceptMgr.ok()).toBe(true)

      // Branch manager attempting to invite an ADMIN must be rejected (403) & audited
      const escalateInvite = await mgrPage.request.post(
        `/api/v1/businesses/${business.id}/invitations`,
        {
          data: {
            phoneNumber: uniquePhone('p5esc'),
            displayName: 'تلاش ارتقای غیرمجاز',
            role: 'ADMIN',
            isBookable: false,
          },
        },
      )
      expect(escalateInvite.status()).toBe(403)

      // Branch manager CANNOT resend an ADMIN invitation (H6)
      const pendingAdmForResend = await page.request.post(
        `/api/v1/businesses/${business.id}/invitations`,
        {
          data: {
            phoneNumber: uniquePhone('p5rsd'),
            displayName: 'ادمین در انتظار',
            role: 'ADMIN',
            branchId: null,
            isBookable: false,
          },
        },
      )
      expect(pendingAdmForResend.status()).toBe(201)
      const { invitation: pendingAdmInv } = await pendingAdmForResend.json()
      const badResend = await mgrPage.request.patch(
        `/api/v1/businesses/${business.id}/invitations/${pendingAdmInv.id}`,
      )
      expect(badResend.status()).toBe(403)

      // Branch manager cannot revoke a higher-privilege ADMIN invitation
      const badRevoke = await mgrPage.request.delete(
        `/api/v1/businesses/${business.id}/invitations/${pendingAdmInv.id}`,
      )
      expect(badRevoke.status()).toBe(403)

      // Owner cannot create BRANCH_MANAGER or OPERATOR without a branchId (strict 403)
      const mgrNoBranch = await page.request.post(
        `/api/v1/businesses/${business.id}/invitations`,
        {
          data: {
            phoneNumber: uniquePhone('p5nbr'),
            displayName: 'مدیر شعبه بدون شعبه',
            role: 'BRANCH_MANAGER',
            branchId: null,
            isBookable: false,
          },
        },
      )
      expect(mgrNoBranch.status()).toBe(403)

      const opNoBranch = await page.request.post(
        `/api/v1/businesses/${business.id}/invitations`,
        {
          data: {
            phoneNumber: uniquePhone('p5onb'),
            displayName: 'اپراتور بدون شعبه',
            role: 'OPERATOR',
            branchId: null,
            isBookable: false,
          },
        },
      )
      expect(opNoBranch.status()).toBe(403)
    } finally {
      await mgrCtx.close()
    }

    // Owner verifies SECURITY_ROLE_ESCALATION_DENIED & INVITATION_ACCEPTED in audit log
    const auditRes = await page.request.get(`/api/v1/audit-logs?businessId=${business.id}`)
    expect(auditRes.ok()).toBe(true)
    const auditJson = await auditRes.json()
    const actions = new Set(auditJson.logs.map((l: { action: string }) => l.action))
    expect(actions.has('INVITATION_CREATED')).toBe(true)
    expect(actions.has('INVITATION_ACCEPTED')).toBe(true)
    expect(actions.has('SECURITY_ROLE_ESCALATION_DENIED')).toBe(true)

    // 4. Missing confirmText must be rejected with 400
    const missingConfirmRes = await page.request.post(
      `/api/v1/businesses/${business.id}/transfer-ownership`,
      {
        data: {
          targetMemberId: coAdminMemberId,
          demotePreviousOwnerTo: 'ADMIN',
        },
      },
    )
    expect(missingConfirmRes.status()).toBe(400)

    // Owner performs atomic ownership transfer to co-admin with explicit confirmation
    const transferRes = await page.request.post(
      `/api/v1/businesses/${business.id}/transfer-ownership`,
      {
        data: {
          targetMemberId: coAdminMemberId,
          demotePreviousOwnerTo: 'ADMIN',
          confirmText: 'TRANSFER',
        },
      },
    )
    expect(transferRes.ok()).toBe(true)
    const transferJson = await transferRes.json()
    expect(transferJson.newOwner.role).toBe('OWNER')
    expect(transferJson.previousOwner.role).toBe('ADMIN')

    // Previous owner (now ADMIN) can no longer transfer ownership back
    const deniedTransfer = await page.request.post(
      `/api/v1/businesses/${business.id}/transfer-ownership`,
      {
        data: {
          targetMemberId: ownerMember.id,
          demotePreviousOwnerTo: 'ADMIN',
          confirmText: 'TRANSFER',
        },
      },
    )
    expect(deniedTransfer.status()).toBe(403)
  })

  test('Enforces OPERATOR RBAC allow/deny matrix, branch isolation, and instant deactivation', async ({
    page,
    browser,
  }) => {
    const ownerPhone = uniquePhone('p5opown')
    const operatorPhone = uniquePhone('p5opusr')
    const custPhone = uniquePhone('p5opcust')
    const ts = Date.now().toString().slice(-6)

    // 1. Owner creates a 2-branch business with one service in each branch
    await signInViaApi(page, ownerPhone)
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'کلینیک دو شعبه اپراتور',
        slug: `op-clinic-${ts}`,
        categoryId: 'clinic',
        city: 'تهران',
        isPublic: false,
        allowCashPayment: true,
        allowOnlinePayment: true,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches } = await bizRes.json()
    const branchA = branches[0]

    const brBRes = await page.request.post(`/api/v1/businesses/${business.id}/branches`, {
      data: { name: 'شعبه دوم تست', city: 'تهران', address: 'جردن' },
    })
    expect(brBRes.ok()).toBe(true)
    const { branch: branchB } = await brBRes.json()

    const svcARes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branchA.id,
        title: 'Visit A',
        titleFa: 'ویزیت شعبه الف',
        duration: 30,
        priceToman: 250000,
      },
    })
    expect(svcARes.ok()).toBe(true)
    const { service: svcA } = await svcARes.json()

    const svcBRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branchB.id,
        title: 'Visit B',
        titleFa: 'ویزیت شعبه ب',
        duration: 30,
        priceToman: 350000,
      },
    })
    expect(svcBRes.ok()).toBe(true)
    const { service: svcB } = await svcBRes.json()

    // Create one booking in Branch A and one in Branch B
    const custCtx = await browser.newContext()
    const custPage = await custCtx.newPage()
    let bookingAId = ''
    let bookingBId = ''
    try {
      await signInViaApi(custPage, custPhone)
      const bkARes = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: svcA.id,
          attendeeName: 'مشتری شعبه الف',
          attendeePhone: custPhone,
          startTime: '2027-01-09T06:30:00.000Z',
          paymentMethod: 'CASH',
        },
      })
      expect(bkARes.ok()).toBe(true)
      bookingAId = (await bkARes.json()).booking.id

      const bkBRes = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: svcB.id,
          attendeeName: 'مشتری شعبه ب',
          attendeePhone: custPhone,
          startTime: '2027-01-09T08:00:00.000Z',
          paymentMethod: 'CASH',
        },
      })
      expect(bkBRes.ok()).toBe(true)
      bookingBId = (await bkBRes.json()).booking.id
    } finally {
      await custCtx.close()
    }

    // Owner creates an AUTHOR_ONLY private consultant note
    const clientsRes = await page.request.get(`/api/v1/clients?businessId=${business.id}`)
    expect(clientsRes.ok()).toBe(true)
    const { clients } = await clientsRes.json()
    expect(clients.length).toBeGreaterThanOrEqual(1)

    const privNoteRes = await page.request.post('/api/v1/notes', {
      data: {
        businessId: business.id,
        clientKey: clients[0].key,
        bookingId: bookingAId,
        title: 'یادداشت محرمانه پزشک',
        content: 'فقط برای پزشک نویسنده',
        visibility: 'AUTHOR_ONLY',
      },
    })
    expect(privNoteRes.status()).toBe(201)

    // Invite OPERATOR scoped strictly to Branch A
    const invOpRes = await page.request.post(`/api/v1/businesses/${business.id}/invitations`, {
      data: {
        phoneNumber: operatorPhone,
        displayName: 'اپراتور پذیرش شعبه الف',
        role: 'OPERATOR',
        branchId: branchA.id,
        isBookable: false,
      },
    })
    expect(invOpRes.status()).toBe(201)
    const { invitation: opInvite, inviteToken: opInviteToken } = await invOpRes.json()
    expect(typeof opInviteToken).toBe('string')
    expect(opInviteToken.length).toBeGreaterThanOrEqual(24)

    // Operator accepts invite and verifies allow/deny matrix
    const opCtx = await browser.newContext()
    const opPage = await opCtx.newPage()
    let operatorMemberId = ''
    try {
      await signInViaApi(opPage, operatorPhone)
      // Wrong inviteToken must be rejected with 403
      const badTokenRes = await opPage.request.post(
        `/api/v1/invitations/${opInvite.id}/respond`,
        { data: { decision: 'ACCEPT', inviteToken: 'wrong-token-0123456789abcdef' } },
      )
      expect(badTokenRes.status()).toBe(403)

      const acceptOp = await opPage.request.post(
        `/api/v1/invitations/${opInvite.id}/respond`,
        { data: { decision: 'ACCEPT', inviteToken: opInviteToken } },
      )
      expect(acceptOp.ok()).toBe(true)
      operatorMemberId = (await acceptOp.json()).member.id

      // ALLOWED: Operator can list bookings for Branch A, and MUST NOT see Branch B booking
      const opBookingsRes = await opPage.request.get(`/api/bookings?businessId=${business.id}`)
      expect(opBookingsRes.ok()).toBe(true)
      const opBookings = (await opBookingsRes.json()).bookings as Array<{ id: string }>
      const opIds = opBookings.map((b) => b.id)
      expect(opIds).toContain(bookingAId)
      expect(opIds).not.toContain(bookingBId)

      // DENIED: Operator cannot modify a booking in Branch B
      const crossBranchPatch = await opPage.request.patch(`/api/bookings/${bookingBId}`, {
        data: { action: 'cancel', reason: 'تلاش غیرمجاز' },
      })
      expect(crossBranchPatch.status()).toBe(404)

      // DENIED: Operator cannot read finance ledger, payouts, or coupons
      const opFinance = await opPage.request.get(`/api/v1/finance?businessId=${business.id}`)
      expect(opFinance.status()).toBe(403)

      const opCouponPost = await opPage.request.post('/api/v1/coupons', {
        data: {
          businessId: business.id,
          code: `OPDENY${ts}`,
          discountType: 'PERCENT',
          discountValue: 10,
        },
      })
      expect(opCouponPost.status()).toBe(403)

      // DENIED: Operator cannot create AUTHOR_ONLY private notes or read owner's private note
      const opPrivNote = await opPage.request.post('/api/v1/notes', {
        data: {
          businessId: business.id,
          clientKey: clients[0].key,
          title: 'یادداشت غیرمجاز اپراتور',
          content: 'نباید ذخیره شود',
          visibility: 'AUTHOR_ONLY',
        },
      })
      expect(opPrivNote.status()).toBe(403)

      const opReadNotes = await opPage.request.get(`/api/v1/notes?businessId=${business.id}`)
      expect(opReadNotes.ok()).toBe(true)
      expect(JSON.stringify(await opReadNotes.json())).not.toContain('یادداشت محرمانه پزشک')

      // ALLOWED: Operator can create a shared BUSINESS_STAFF note
      const opSharedNote = await opPage.request.post('/api/v1/notes', {
        data: {
          businessId: business.id,
          clientKey: clients[0].key,
          title: 'یادداشت پذیرش',
          content: 'بیمار فرم پذیرش را تکمیل کرد',
          visibility: 'BUSINESS_STAFF',
        },
      })
      expect(opSharedNote.status()).toBe(201)

      // DENIED: Operator cannot edit or delete another member's BUSINESS_STAFF note (M1)
      const ownerSharedNoteRes = await page.request.post('/api/v1/notes', {
        data: {
          businessId: business.id,
          clientKey: clients[0].key,
          title: 'یادداشت پزشک برای پرسنل',
          content: 'محتوای فقط قابل ویرایش توسط پزشک یا مدیر',
          visibility: 'BUSINESS_STAFF',
        },
      })
      expect(ownerSharedNoteRes.status()).toBe(201)
      const { note: ownerSharedNote } = await ownerSharedNoteRes.json()
      const opEditOtherNote = await opPage.request.patch(`/api/v1/notes/${ownerSharedNote.id}`, {
        data: { businessId: business.id, content: 'تغییر غیرمجاز اپراتور' },
      })
      expect(opEditOtherNote.status()).toBe(403)
      const opDeleteOtherNote = await opPage.request.delete(
        `/api/v1/notes/${ownerSharedNote.id}?businessId=${business.id}`,
      )
      expect(opDeleteOtherNote.status()).toBe(403)

      // Owner deactivates OPERATOR -> immediate access revocation
      const deactivateRes = await page.request.patch(
        `/api/v1/businesses/${business.id}/staff/${operatorMemberId}`,
        { data: { isActive: false } },
      )
      expect(deactivateRes.ok()).toBe(true)

      const afterRevokeBookings = await opPage.request.get(
        `/api/bookings?businessId=${business.id}`,
      )
      expect(afterRevokeBookings.status()).toBe(403)

      const afterRevokeStream = await opPage.request.get(
        `/api/v1/events/stream?businessId=${business.id}`,
      )
      expect(afterRevokeStream.status()).toBe(403)
    } finally {
      await opCtx.close()
    }
  })

  test('Supports invitation revoke lifecycle and blocks accepting a revoked invitation', async ({
    page,
    browser,
  }) => {
    const ownerPhone = uniquePhone('p5revown')
    const inviteePhone = uniquePhone('p5revusr')
    const ts = Date.now().toString().slice(-6)

    await signInViaApi(page, ownerPhone)
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'مجموعه تست لغو دعوت',
        slug: `rev-inv-${ts}`,
        categoryId: 'salon',
        city: 'تهران',
        isPublic: false,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business } = await bizRes.json()

    const invRes = await page.request.post(`/api/v1/businesses/${business.id}/invitations`, {
      data: {
        phoneNumber: inviteePhone,
        displayName: 'عضو لغوشده',
        role: 'STAFF',
        isBookable: true,
      },
    })
    expect(invRes.status()).toBe(201)
    const { invitation } = await invRes.json()

    // Resend invitation
    const resendRes = await page.request.patch(
      `/api/v1/businesses/${business.id}/invitations/${invitation.id}`,
    )
    expect(resendRes.ok()).toBe(true)

    // Revoke invitation
    const revokeRes = await page.request.delete(
      `/api/v1/businesses/${business.id}/invitations/${invitation.id}`,
    )
    expect(revokeRes.ok()).toBe(true)

    // Invitee attempts to accept revoked invitation -> rejected (409)
    const inviteeCtx = await browser.newContext()
    const inviteePage = await inviteeCtx.newPage()
    try {
      await signInViaApi(inviteePage, inviteePhone)
      const acceptRevoked = await inviteePage.request.post(
        `/api/v1/invitations/${invitation.id}/respond`,
        { data: { decision: 'ACCEPT' } },
      )
      expect([400, 404, 409]).toContain(acceptRevoked.status())
    } finally {
      await inviteeCtx.close()
    }
  })
})
