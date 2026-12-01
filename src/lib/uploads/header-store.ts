// src/lib/uploads/header-store.ts
// Validated image upload store for business headers & logos.
// Validates magic bytes (PNG/JPEG/WebP) and enforces max 2MB file size.

export type AllowedMimeType = 'image/png' | 'image/jpeg' | 'image/webp'

export interface UploadedHeaderAsset {
  id: string
  ownerId: string
  mimeType: AllowedMimeType
  bytes: Buffer
  filename: string
  createdAt: Date
}

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 // 2 MB

const globalForUploads = globalThis as unknown as {
  __ttUploadStore?: Map<string, UploadedHeaderAsset>
}

const uploadStore: Map<string, UploadedHeaderAsset> =
  globalForUploads.__ttUploadStore ??
  (globalForUploads.__ttUploadStore = new Map())

export function detectImageMimeFromBytes(buf: Buffer): AllowedMimeType | null {
  if (buf.length < 12) return null

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png'
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg'
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }

  return null
}

export function saveUploadedImage(params: {
  ownerId: string
  bytes: Buffer
  filename: string
}): { asset?: UploadedHeaderAsset; error?: string } {
  if (params.bytes.length === 0) {
    return { error: 'فایل تصویر خالی است.' }
  }
  if (params.bytes.length > MAX_UPLOAD_BYTES) {
    return { error: 'حجم تصویر نباید بیشتر از ۲ مگابایت باشد.' }
  }

  const detectedMime = detectImageMimeFromBytes(params.bytes)
  if (!detectedMime) {
    return { error: 'فرمت تصویر باید PNG، JPEG یا WebP معتبر باشد.' }
  }

  const sanitizedName = params.filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80)

  const asset: UploadedHeaderAsset = {
    id: crypto.randomUUID(),
    ownerId: params.ownerId,
    mimeType: detectedMime,
    bytes: params.bytes,
    filename: sanitizedName || 'header',
    createdAt: new Date(),
  }

  uploadStore.set(asset.id, asset)
  return { asset }
}

export function getUploadedImage(id: string): UploadedHeaderAsset | null {
  if (!/^[a-zA-Z0-9-]+$/.test(id)) return null
  return uploadStore.get(id) ?? null
}
