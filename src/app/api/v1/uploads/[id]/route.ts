// src/app/api/v1/uploads/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getUploadedImage } from '@/lib/uploads/header-store'

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const asset = getUploadedImage(params.id)
  if (!asset) {
    return NextResponse.json({ error: 'تصویر یافت نشد.' }, { status: 404 })
  }

  return new NextResponse(new Uint8Array(asset.bytes), {
    status: 200,
    headers: {
      'Content-Type': asset.mimeType,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
