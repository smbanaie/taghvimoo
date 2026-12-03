// src/app/api/v1/uploads/header/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { requireBusinessRole } from '@/lib/tenants/repository'
import { MAX_UPLOAD_BYTES, saveUploadedImage } from '@/lib/uploads/header-store'

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای آپلود تصویر باید وارد شوید.' }, { status: 401 })
  }

  try {
    const formData = await req.formData()
    const file = formData.get('file')
    const rawBusinessId = formData.get('businessId')
    const businessId = typeof rawBusinessId === 'string' && rawBusinessId.trim() ? rawBusinessId.trim() : null

    if (businessId) {
      const member = await requireBusinessRole(businessId, session.id, [
        'OWNER',
        'ADMIN',
        'BRANCH_MANAGER',
      ])
      if (!member) {
        return NextResponse.json({ error: 'مجوز آپلود تصویر برای این کسب‌وکار را ندارید.' }, { status: 403 })
      }
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'فایل تصویر ارسال نشده است.' }, { status: 400 })
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'حجم فایل نباید بیشتر از ۲ مگابایت باشد.' },
        { status: 400 },
      )
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const saved = saveUploadedImage({
      ownerId: session.id,
      bytes: buffer,
      filename: file.name || 'header',
    })

    if (saved.error || !saved.asset) {
      return NextResponse.json({ error: saved.error || 'فایل نامعتبر است.' }, { status: 400 })
    }

    const url = `/api/v1/uploads/${saved.asset.id}`
    if (businessId) {
      await dispatchDomainEvent({
        businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'HEADER_ADDED',
        entityType: 'MEDIA',
        entityId: saved.asset.id,
        summaryFa: 'آپلود تصویر هدر اختصاصی کسب‌وکار',
        metadata: {
          businessId,
          assetId: saved.asset.id,
          headerImageUrl: url,
          mimeType: saved.asset.mimeType,
        },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json(
      {
        success: true,
        id: saved.asset.id,
        url,
        mimeType: saved.asset.mimeType,
      },
      { status: 201 },
    )
  } catch (err) {
    console.error('upload-header error:', err)
    return NextResponse.json({ error: 'خطا در آپلود تصویر.' }, { status: 500 })
  }
}
