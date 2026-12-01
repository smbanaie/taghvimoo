// src/lib/notes/types.ts
// Shared TypeScript interfaces for Phase P3-1 Private Consultant / Business
// Notes and Client Dossiers.

export type NoteVisibilityValue = 'AUTHOR_ONLY' | 'BUSINESS_STAFF'

export interface NoteChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface ClientNoteRecord {
  id: string
  businessId: string
  authorMemberId: string
  authorName: string
  customerId: string
  customerKey: string
  customerName: string
  bookingId: string | null
  visibility: NoteVisibilityValue
  title: string
  content: string
  checklist: NoteChecklistItem[]
  colorTag: string | null
  attachments: string[]
  isArchived: boolean
  canEdit: boolean
  createdAt: Date
  updatedAt: Date
}

export interface ClientSummary {
  /** Stable key used in client routes: `u-<userId>` or `p-<phone>`. */
  key: string
  customerId: string | null
  name: string
  phone: string
  bookingsCount: number
  lastBookingAt: string | null
  totalPaidToman: number
  notesCount: number
  tags: string[]
}

export interface ClientDossierBooking {
  id: string
  serviceTitle: string
  staffName: string | null
  startTime: Date
  jalaliDateFa: string
  status: string
  paymentMethod: string
  paymentStatus: string
  netAmountToman: number
}

export interface ClientDossier {
  client: ClientSummary
  bookings: ClientDossierBooking[]
  notes: ClientNoteRecord[]
}
