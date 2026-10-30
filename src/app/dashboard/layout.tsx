// src/app/dashboard/layout.tsx
'use client'

import { getSessionFromCookie } from '@/lib/auth/session-client'
import { useEffect, useState } from 'react'
import type { SessionUser } from '@/lib/auth/session'

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const s = getSessionFromCookie()
    setSession(s)
    setLoading(false)
  }, [])

  if (loading) return null

  if (!session) {
    document.cookie = 'tt_session=; path=/; max-age=0'
    window.location.href = '/auth'
    return null
  }

  return (
    <div className="flex min-h-screen bg-gray-50 text-right rtl">
      <aside className="hidden md:flex md:w-64 flex-col border-r border-gray-200 bg-white">
        <div className="p-6 border-b border-gray-200">
          <h1 className="text-lg font-bold text-gray-900">time-table.ir</h1>
          <p className="text-sm text-gray-500">داشبورد کاربر</p>
        </div>
        <nav className="p-4 space-y-2">
          <a
            href="/dashboard"
            className="flex items-center gap-3 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 font-medium"
          >
            داشبورد
          </a>
          <a
            href="/dashboard/event-types"
            className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-100 text-gray-700 font-medium transition"
          >
            انواع رویداد
          </a>
          <a
            href="/dashboard/bookings"
            className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-100 text-gray-700 font-medium transition"
          >
            نوبت‌های من
          </a>
          <a
            href="/dashboard/profile"
            className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-100 text-gray-700 font-medium transition"
          >
            پروفایل
          </a>
        </nav>
        <div className="mt-auto p-6 border-t border-gray-200">
          <button
            onClick={() => {
              document.cookie = 'tt_session=; path=/; max-age=0'
              window.location.href = '/auth'
            }}
            className="w-full px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition"
          >
            خروج
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6 md:p-8">
        {children}
      </main>
    </div>
  )
}
