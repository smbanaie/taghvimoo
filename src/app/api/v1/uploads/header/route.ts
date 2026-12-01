// src/app/api/v1/uploads/header/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { MAX_UPLOAD_BYTES, saveUploadedImage } from '@/lib/uploads/header-store'

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای آپلود تصویر باید وارد شوید.' }, { status: 401 })
  }

  try {
    const formData = await req.formData()
    const file = formData.get('file')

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

    return NextResponse.json(
      {
        success: true,
        id: saved.asset.id,
        url: `/api/v1/uploads/${saved.asset.id}`,
        mimeType: saved.asset.mimeType,
      },
      { status: 201 },
    )
  } catch (err) {
    console.error('upload-header error:', err)
    return NextResponse.json({ error: 'خطا در آپلود تصویر.' }, { status: 500 })
  }
}
