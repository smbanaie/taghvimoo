// src/lib/event-types/catalog.ts
// Event types offered by the demo host. Used by the booking API when no
// database is configured, and for the dashboard's "active event types" stat.
export interface CatalogEventType {
  id: string
  title: string
  titleFa: string
  durationMinutes: number
  isActive: boolean
}

/**
 * Host that owns demo bookings when nobody is signed in. In the database path
 * the host comes from the event type's owner instead.
 */
export const DEMO_HOST_ID = 'demo-host'

export const DEFAULT_EVENT_TYPES: CatalogEventType[] = [
  {
    id: 'consultation',
    title: 'Consultation',
    titleFa: 'مشاوره',
    durationMinutes: 30,
    isActive: true,
  },
  {
    id: 'followup',
    title: 'Follow-up',
    titleFa: 'پیگیری',
    durationMinutes: 15,
    isActive: true,
  },
]

export function getCatalogEventType(id: string): CatalogEventType | null {
  return DEFAULT_EVENT_TYPES.find((e) => e.id === id) ?? null
}

export function countActiveCatalogEventTypes(): number {
  return DEFAULT_EVENT_TYPES.filter((e) => e.isActive).length
}
