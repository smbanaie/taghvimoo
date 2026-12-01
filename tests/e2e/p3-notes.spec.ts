// tests/e2e/p3-notes.spec.ts
// Phase P3-1 — Private consultant notes & client dossiers.
// Verifies: client aggregation from real bookings, note CRUD, business-staff
// visibility, and that AUTHOR_ONLY notes never leak to the business owner or
// other staff members.
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Phase P3-1 — Private notes & client dossiers', () => {
  test('aggregates clients, stores notes, and isolates AUTHOR_ONLY notes', async ({ page }) => {
    const ownerPhone = uniquePhone('p3own')
    const staffPhone = uniquePhone('p3stf')
    const customerPhone = '۰۹۱۲۳۳۳۴۴۵۵'

    await signInViaApi(page, ownerPhone)

    const slug = `p3-notes-${Date.now().toString().slice(-6)}`
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'کلینیک یادداشت آزمایشی',
        slug,
        categoryId: 'tech_consulting',
        city: 'تهران',
        isPublic: false,
        allowCashPayment: true,
        allowOnlinePayment: true,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches, staff } = await bizRes.json()

    for (let weekday = 0; weekday < 7; weekday++) {
      await page.request.post('/api/availability', {
        data: {
          businessId: business.id,
          branchId: branches[0].id,
          memberId: staff.id,
          weekday,
          startTime: '09:00',
          endTime: '18:00',
        },
      })
    }

    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branches[0].id,
        title: 'Consultation',
        titleFa: 'مشاوره تخصصی',
        duration: 30,
        priceToman: 300000,
      },
    })
    expect(svcRes.ok()).toBe(true)
    const { service } = await svcRes.json()

    const bookingRes = await page.request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'مریم رضایی',
        attendeePhone: customerPhone,
        startTime: '2027-05-19T06:30:00.000Z',
      },
    })
    expect(bookingRes.ok()).toBe(true)
    const booked = await bookingRes.json()
    const bookingId: string = booked.booking.id

    // 1. Client dossier is aggregated from the real booking
    const clientsRes = await page.request.get(
      `/api/v1/clients?businessId=${business.id}`,
    )
    expect(clientsRes.ok()).toBe(true)
    const { clients } = await clientsRes.json()
    const client = clients.find((c: { phone: string }) => c.phone === '09123334455')
    expect(client).toBeTruthy()
    expect(client.bookingsCount).toBeGreaterThanOrEqual(1)
    expect(client.name).toContain('مریم')

    // 2. Owner writes a business-wide note
    const createRes = await page.request.post('/api/v1/notes', {
      data: {
        businessId: business.id,
        clientKey: client.key,
        title: 'ترجیح تماس صبح‌ها',
        content: 'مشتری ترجیح می‌دهد پیگیری‌ها صبح قبل از ساعت ۱۰ انجام شود.',
        visibility: 'BUSINESS_STAFF',
        bookingId,
        colorTag: 'emerald',
        checklist: [{ text: 'ارسال پیام یادآوری', done: false }],
      },
    })
    expect(createRes.status()).toBe(201)
    const created = await createRes.json()
    expect(created.note.visibility).toBe('BUSINESS_STAFF')

    // 3. Dossier returns the note with the checklist
    const dossierRes = await page.request.get(
      `/api/v1/clients/${encodeURIComponent(client.key)}?businessId=${business.id}`,
    )
    expect(dossierRes.ok()).toBe(true)
    const dossier = await dossierRes.json()
    expect(dossier.notes.length).toBe(1)
    expect(dossier.notes[0].title).toBe('ترجیح تماس صبح‌ها')
    expect(dossier.notes[0].checklist[0].text).toBe('ارسال پیام یادآوری')

    // 4. Add a second staff member who can sign in with OTP
    const staffMemberRes = await page.request.post(
      `/api/v1/businesses/${business.id}/staff`,
      {
        data: {
          displayName: 'دکتر همکار',
          phoneNumber: staffPhone.replace(/[۰-۹]/g, (d) =>
            String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
          ),
          role: 'STAFF',
          branchId: branches[0].id,
        },
      },
    )
    expect(staffMemberRes.ok()).toBe(true)

    // 5. Owner writes a private AUTHOR_ONLY note
    const privateRes = await page.request.post('/api/v1/notes', {
      data: {
        businessId: business.id,
        clientKey: client.key,
        title: 'یادداشت خصوصی مالک',
        content: 'این یادداشت فقط باید برای نویسنده قابل مشاهده باشد.',
        visibility: 'AUTHOR_ONLY',
        colorTag: 'rose',
      },
    })
    expect(privateRes.status()).toBe(201)
    const privateNote = await privateRes.json()

    // 6. Staff member sees only the business-wide note
    await signInViaApi(page, staffPhone)
    const staffNotesRes = await page.request.get(
      `/api/v1/notes?businessId=${business.id}`,
    )
    expect(staffNotesRes.ok()).toBe(true)
    const staffNotes = (await staffNotesRes.json()).notes as Array<{
      id: string
      visibility: string
    }>
    expect(staffNotes.some((n) => n.visibility === 'BUSINESS_STAFF')).toBe(true)
    expect(staffNotes.some((n) => n.id === privateNote.note.id)).toBe(false)

    // Staff cannot delete the owner's private note either
    const forbiddenDelete = await page.request.delete(
      `/api/v1/notes/${privateNote.note.id}?businessId=${business.id}`,
    )
    expect(forbiddenDelete.status()).toBe(403)

    // 7. Staff writes their own AUTHOR_ONLY note
    const staffPrivateRes = await page.request.post('/api/v1/notes', {
      data: {
        businessId: business.id,
        clientKey: client.key,
        title: 'یادداشت خصوصی همکار',
        content: 'فقط برای دکتر همکار.',
        visibility: 'AUTHOR_ONLY',
        colorTag: 'sky',
      },
    })
    expect(staffPrivateRes.status()).toBe(201)
    const staffPrivate = await staffPrivateRes.json()

    // 8. Owner must not see the staff member's private note
    await signInViaApi(page, ownerPhone)
    const ownerNotesRes = await page.request.get(
      `/api/v1/notes?businessId=${business.id}`,
    )
    expect(ownerNotesRes.ok()).toBe(true)
    const ownerNotes = (await ownerNotesRes.json()).notes as Array<{ id: string }>
    expect(ownerNotes.some((n) => n.id === staffPrivate.note.id)).toBe(false)
    expect(ownerNotes.some((n) => n.id === privateNote.note.id)).toBe(true)

    // 9. Editing another author's private note is rejected
    const patchForbidden = await page.request.patch(
      `/api/v1/notes/${staffPrivate.note.id}`,
      {
        data: { businessId: business.id, title: 'تلاش برای ویرایش' },
      },
    )
    expect(patchForbidden.status()).toBe(403)

    // 10. Dashboard UI: client list -> dossier -> create note via UI
    await page.goto('/dashboard/clients')
    await expect(page.locator('[data-testid="client-card"]').first()).toBeVisible()
    await expect(page.getByText('مریم رضایی').first()).toBeVisible()

    await page.locator('[data-testid="client-open-btn"]').first().click()
    await expect(page.locator('[data-testid="dossier-client-name"]')).toBeVisible()
    await expect(page.locator('[data-testid="note-card"]').first()).toBeVisible()

    await page.fill('[data-testid="note-title-input"]', 'یادداشت از رابط کاربری')
    await page.fill(
      '[data-testid="note-content-input"]',
      'ثبت یادداشت از طریق داشبورد برای اطمینان از کارکرد فرم.',
    )
    await page.selectOption('[data-testid="note-visibility-select"]', 'BUSINESS_STAFF')
    await page.click('[data-testid="note-save-btn"]')
    await expect(page.getByText('یادداشت با موفقیت ثبت شد.')).toBeVisible()
    await expect(page.getByText('یادداشت از رابط کاربری')).toBeVisible()

    // 11. Notes index page shows the notes for this business
    await page.goto('/dashboard/notes')
    await expect(page.locator('[data-testid="note-list-item"]').first()).toBeVisible()
  })
})
