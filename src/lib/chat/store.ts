// src/lib/chat/store.ts
// In-memory fallback store for chat threads/messages, used when PostgreSQL is
// unreachable (mirrors the notes / tenants / finance stores).
import type { ChatMessageRecord, ChatSenderTypeValue } from './types'

export interface ChatThreadMemoryRecord {
  id: string
  businessId: string
  customerId: string
  bookingId: string | null
  lastMessageAt: Date
  createdAt: Date
}

export interface ChatMessageMemoryRecord {
  id: string
  threadId: string
  senderUserId: string | null
  senderType: ChatSenderTypeValue
  body: string
  attachments: string[]
  readAt: Date | null
  createdAt: Date
}

interface ChatMemoryState {
  threads: Map<string, ChatThreadMemoryRecord>
  messages: Map<string, ChatMessageMemoryRecord>
}

const globalForChat = globalThis as unknown as {
  __ttChatStore?: ChatMemoryState
}

function getState(): ChatMemoryState {
  if (!globalForChat.__ttChatStore) {
    globalForChat.__ttChatStore = {
      threads: new Map(),
      messages: new Map(),
    }
  }
  return globalForChat.__ttChatStore
}

export function getChatMemState(): ChatMemoryState {
  return getState()
}

export function clearChatMemoryStore(): void {
  getState().threads.clear()
  getState().messages.clear()
}

export type { ChatMessageRecord }
