// src/app/dashboard/layout.tsx
'use client'

import { getSessionFromCookie } from '@/lib/auth/session-client'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import type { SessionUser } from '@/lib/auth/session'

const NAV = [
  { href: '/dashboard', label: 'داشبورد', icon: 'grid' },
  { href: '/dashboard/availability', label: 'ساعت کار', icon: 'clock' },
  { href: '/dashboard/event-types', label: 'انواع رویداد', icon: 'layers' },
  { href: '/dashboard/bookings', label: 'نوبت‌های من', icon: 'calendar' },
  { href: '/dashboard/profile', label: 'پروفایل', icon: 'user' },
]

function NavIcon({ name }: { name: string }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'h-5 w-5',
    'aria-hidden': true,
  }

  switch (name) {
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      )
    case 'layers':
      return (
        <svg {...common}>
          <path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z" />
          <path d="m4 12 8 4.5 8-4.5M4 16.5 12 21l8-4.5" />
        </svg>
      )
    case 'calendar':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
      )
    case 'user':
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
        </svg>
      )
    default:
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="2" />
          <rect x="14" y="3" width="7" height="7" rx="2" />
          <rect x="3" y="14" width="7" height="7" rx="2" />
          <rect x="14" y="14" width="7" height="7" rx="2" />
        </svg>
      )
  }
}

function logout() {
  document.cookie = 'tt_session=; path=/; max-age=0'
  window.location.href = '/auth'
}

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [loading, setLoading] = useState(true)
  const pathname = usePathname()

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

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname.startsWith(href)

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-right text-slate-900 rtl">
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur md:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <a href="/" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-xs font-bold text-white">
              ت
            </span>
            <span className="text-sm font-bold">
              time-table<span className="text-primary">.ir</span>
            </span>
          </a>
          <button
            onClick={logout}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            خروج
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${
                isActive(item.href)
                  ? 'bg-primary/10 text-primary'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>

      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-l border-slate-200/80 bg-white md:flex">
          <div className="border-b border-slate-100 p-5">
            <a href="/" className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
                ت
              </span>
              <span className="text-base font-bold">
                time-table<span className="text-primary">.ir</span>
              </span>
            </a>
            <p className="mt-3 truncate text-xs text-slate-500">
              {session.name || <bdi>{session.phoneNumber}</bdi>}
            </p>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive(item.href)
                    ? 'bg-primary/10 text-primary'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <NavIcon name={item.icon} />
                {item.label}
              </a>
            ))}
          </nav>

          <div className="border-t border-slate-100 p-3">
            <a
              href="/book/demo"
              className="mb-2 flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              مشاهدهٔ صفحهٔ رزرو
            </a>
            <button
              onClick={logout}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden
              >
                <path d="M15 17l5-5-5-5M20 12H9M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6" />
              </svg>
              خروج
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>
    </div>
  )
}
