// tests/e2e/p3-chat.spec.ts
// Phase P3-2 — In-App Chat & Unified Inbox.
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Phase P3-2 — In-App Chat & Unified Inbox', () => {
  test('customer and staff exchange messages with unread counts, booking cards, and strict access control', async ({
    page,
    request,
  }) => {
    const ownerPhone = uniquePhone('chown')
    const customerPhone = uniquePhone('chcust')
    const outsiderPhone = uniquePhone('chout')

    // 1. Owner creates a bookable business
    await signInViaApi(page, ownerPhone)
    const slug = `e2e-chat-${Date.now().toString().slice(-6)}`
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'کلینیک گفتگوی آزمایشی',
        slug,
        categoryId: 'tech_consulting',
        city: 'تهران',
        isPublic: true,
        allowCashPayment: true,
        allowOnlinePayment: true,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches, staff } = await bizRes.json()

    for (let weekday = 0; weekday < 7; weekday++) {
      const av = await page.request.post('/api/availability', {
        data: {
          businessId: business.id,
          branchId: branches[0].id,
          memberId: staff.id,
          weekday,
          startTime: '09:00',
          endTime: '18:00',
        },
      })
      expect(av.ok()).toBe(true)
    }

    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branches[0].id,
        title: 'Chat Session',
        titleFa: 'جلسه گفتگو',
        duration: 30,
        priceToman: 0,
        allowCash: true,
        allowOnline: false,
      },
    })
    expect(svcRes.ok()).toBe(true)
    const { service } = await svcRes.json()

    // 2. Anonymous customer books the service
    const bookingRes = await request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'مشتری گفتگو',
        attendeePhone: customerPhone,
        startTime: '2027-04-14T07:30:00.000Z',
        paymentMethod: 'FREE',
      },
    })
    expect(bookingRes.ok()).toBe(true)
    const booking = (await bookingRes.json()).booking

    // 3. Customer starts a thread linked to the booking
    await signInViaApi(page, customerPhone)
    const startRes = await page.request.post('/api/v1/chat/threads', {
      data: {
        businessId: business.id,
        bookingId: booking.id,
        body: 'سلام، دربارهٔ نوبت فردا سؤال داشتم.',
      },
    })
    expect(startRes.status()).toBe(201)
    const started = await startRes.json()
    const threadId = started.thread.id
    expect(started.thread.bookingId).toBe(booking.id)
    expect(started.messages.length).toBe(1)
    expect(started.messages[0].senderType).toBe('CUSTOMER')

    // 4. Staff inbox sees the thread with one unread message and the booking card
    await signInViaApi(page, ownerPhone)
    const staffListRes = await page.request.get(
      `/api/v1/chat/threads?businessId=${business.id}`,
    )
    expect(staffListRes.ok()).toBe(true)
    const staffList = await staffListRes.json()
    const staffThread = staffList.threads.find((t: { id: string }) => t.id === threadId)
    expect(staffThread).toBeTruthy()
    expect(staffThread.unreadCount).toBe(1)
    expect(staffThread.booking?.title).toBe('جلسه گفتگو')
    expect(staffThread.booking?.jalaliDate).toMatch(/^\d{4}\/\d{2}\/\d{2}$/)

    // Opening the thread marks customer messages as read
    const staffDetailRes = await page.request.get(
      `/api/v1/chat/threads/${threadId}?as=staff`,
    )
    expect(staffDetailRes.ok()).toBe(true)
    const staffDetail = await staffDetailRes.json()
    expect(staffDetail.viewer).toBe('STAFF')
    expect(staffDetail.messages[0].body).toContain('نوبت فردا')
    const staffListAfter = await (
      await page.request.get(`/api/v1/chat/threads?businessId=${business.id}`)
    ).json()
    expect(
      staffListAfter.threads.find((t: { id: string }) => t.id === threadId).unreadCount,
    ).toBe(0)

    // Staff replies
    const replyRes = await page.request.post(
      `/api/v1/chat/threads/${threadId}/messages`,
      { data: { body: 'سلام، بله نوبت شما تأیید شده است.', as: 'staff' } },
    )
    expect(replyRes.status()).toBe(201)
    expect((await replyRes.json()).message.senderType).toBe('STAFF')

    // 5. A non-member cannot read or post to the thread
    await signInViaApi(page, outsiderPhone)
    const forbiddenDetail = await page.request.get(
      `/api/v1/chat/threads/${threadId}?as=staff`,
    )
    expect(forbiddenDetail.status()).toBe(403)
    const forbiddenList = await page.request.get(
      `/api/v1/chat/threads?businessId=${business.id}`,
    )
    expect(forbiddenList.status()).toBe(403)
    const forbiddenPost = await page.request.post(
      `/api/v1/chat/threads/${threadId}/messages`,
      { data: { body: 'سلام', as: 'staff' } },
    )
    expect(forbiddenPost.status()).toBe(403)

    // 6. Customer inbox sees the staff reply as unread, then reads it
    await signInViaApi(page, customerPhone)
    const customerList = await (await page.request.get('/api/v1/chat/threads')).json()
    const customerThread = customerList.threads.find(
      (t: { id: string }) => t.id === threadId,
    )
    expect(customerThread.unreadCount).toBe(1)

    const customerDetail = await (
      await page.request.get(`/api/v1/chat/threads/${threadId}?as=customer`)
    ).json()
    expect(customerDetail.viewer).toBe('CUSTOMER')
    expect(customerDetail.messages.at(-1).body).toContain('تأیید شده')
    const customerListAfter = await (
      await page.request.get('/api/v1/chat/threads')
    ).json()
    expect(
      customerListAfter.threads.find((t: { id: string }) => t.id === threadId).unreadCount,
    ).toBe(0)

    // 7. Staff UI: thread list -> panel -> reply
    await signInViaApi(page, ownerPhone)
    await page.goto('/dashboard/inbox')
    await expect(page.locator('[data-testid="inbox-thread-list"]')).toBeVisible()
    await page.click(`[data-testid="inbox-thread-${threadId}"]`)
    await expect(page.locator('[data-testid="chat-booking-card"]')).toContainText(
      'جلسه گفتگو',
    )
    await expect(page.locator('[data-testid="chat-booking-card"]')).toContainText(
      /[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/,
    )
    await page.fill('[data-testid="chat-message-input"]', 'پاسخ از پنل کسب‌وکار')
    await page.click('[data-testid="chat-send-btn"]')
    await expect(
      page.locator('[data-testid="chat-messages"]'),
    ).toContainText('پاسخ از پنل کسب‌وکار')

    // 8. Customer UI sees the thread and the staff reply
    await signInViaApi(page, customerPhone)
    await page.goto('/account/inbox')
    await expect(page.locator('[data-testid="customer-thread-list"]')).toBeVisible()
    await page.click(`[data-testid="customer-thread-${threadId}"]`)
    await expect(
      page.locator('[data-testid="chat-messages"]'),
    ).toContainText('پاسخ از پنل کسب‌وکار')
  })
})
