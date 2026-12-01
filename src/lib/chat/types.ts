// src/lib/chat/types.ts
// Shared TypeScript interfaces for Phase P3-2 In-App Chat & Unified Inbox.

export type ChatSenderTypeValue = 'CUSTOMER' | 'STAFF' | 'SYSTEM'
export type ChatViewerRole = 'STAFF' | 'CUSTOMER'

export interface ChatMessageRecord {
  id: string
  threadId: string
  senderUserId: string | null
  senderName: string
  senderType: ChatSenderTypeValue
  body: string
  attachments: string[]
  readAt: Date | null
  createdAt: Date
}

export interface ChatBookingCard {
  id: string
  title: string
  startTime: Date
  jalaliDate: string
  timeLabel: string
  status: string
}

export interface ChatThreadSummary {
  id: string
  businessId: string
  businessName: string
  customerId: string
  customerName: string
  customerPhone: string
  bookingId: string | null
  booking: ChatBookingCard | null
  lastMessage: {
    body: string
    senderType: ChatSenderTypeValue
    createdAt: Date
  } | null
  unreadCount: number
  lastMessageAt: Date
  createdAt: Date
}

export interface ChatThreadDetail {
  thread: ChatThreadSummary
  messages: ChatMessageRecord[]
  viewer: ChatViewerRole
}
