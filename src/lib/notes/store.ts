// src/lib/notes/store.ts
// In-memory fallback store for private client notes, used when PostgreSQL is
// unreachable (mirrors the tenants / finance / bookings stores).
import type { ClientNoteRecord } from './types'

export interface ClientNoteMemoryRecord extends ClientNoteRecord {
  deletedAt: Date | null
}

const globalForNotes = globalThis as unknown as {
  __ttNotesStore?: Map<string, ClientNoteMemoryRecord>
}

const notes: Map<string, ClientNoteMemoryRecord> =
  globalForNotes.__ttNotesStore ?? (globalForNotes.__ttNotesStore = new Map())

export function getNotesMemState(): Map<string, ClientNoteMemoryRecord> {
  return notes
}

export function clearNotesMemoryStore(): void {
  notes.clear()
}
