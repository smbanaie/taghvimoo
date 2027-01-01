// src/app/dashboard/layout.tsx
'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  Activity,
  BarChart3,
  BellRing,
  Building2,
  Calendar,
  Check,
  Clock,
  Contact,
  Copy,
  Dumbbell,
  ExternalLink,
  Gift,
  History,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  NotebookPen,
  Plus,
  ShieldCheck,
  Ticket,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { fetchCurrentSession, logoutClient } from '@/lib/auth/session-client'
import { canAccessDashboardRoute } from '@/lib/auth/capabilities'
import type { SessionUser } from '@/lib/auth/session'
import { fa } from '@/lib/translations/fa'
import { WorkspaceProvider, useWorkspace } from '@/components/dashboard/workspace-context'
import { WorkspaceSwitcher } from '@/components/dashboard/workspace-switcher'
import { PendingInvitesBanner } from '@/components/dashboard/pending-invites-banner'
import { AccessDenied } from '@/components/dashboard/access-denied'

const NAV = [
  { href: '/dashboard', label: 'داشبورد', icon: 'grid' },
  { href: '/dashboard/businesses', label: 'کسب‌وکارها', icon: 'building' },
  { href: '/dashboard/branches', label: 'شعبه‌ها', icon: 'pin' },
  { href: '/dashboard/staff', label: 'پرسنل و متخصصان', icon: 'users' },
  { href: '/dashboard/event-types', label: 'انواع رویداد', icon: 'layers' },
  { href: '/dashboard/bookings', label: 'نوبت‌های من', icon: 'calendar' },
  { href: '/dashboard/inbox', label: fa.chat.inboxNav, icon: 'chat' },
  { href: '/dashboard/audit-logs', label: fa.auditLogs.nav, icon: 'audit' },
  { href: '/dashboard/activity-logs', label: fa.activityLogs.nav, icon: 'activity' },
  { href: '/settings/notifications', label: fa.notifications.nav, icon: 'bell' },
  { href: '/dashboard/clients', label: 'پروندهٔ مشتریان', icon: 'clients' },
  { href: '/dashboard/notes', label: 'یادداشت‌های خصوصی', icon: 'notes' },
  { href: '/dashboard/memberships', label: 'عضویت و باشگاه', icon: 'dumbbell' },
  { href: '/dashboard/coupons', label: 'کدهای تخفیف', icon: 'ticket' },
  { href: '/dashboard/finance', label: 'مالی و تسویه', icon: 'wallet' },
  { href: '/dashboard/reports', label: 'گزارش‌ها', icon: 'reports' },
  { href: '/dashboard/referrals', label: 'معرفی دوستان', icon: 'gift' },
  { href: '/dashboard/availability', label: 'ساعت کار', icon: 'clock' },
  { href: '/dashboard/profile', label: 'پروفایل', icon: 'user' },
]

function NavIcon({ name }: { name: string }) {
  switch (name) {
    case 'building':
      return <Building2 className="h-5 w-5" aria-hidden />
    case 'pin':
      return <MapPin className="h-5 w-5" aria-hidden />
    case 'users':
      return <Users className="h-5 w-5" aria-hidden />
    case 'clock':
      return <Clock className="h-5 w-5" aria-hidden />
    case 'layers':
      return <Layers className="h-5 w-5" aria-hidden />
    case 'calendar':
      return <Calendar className="h-5 w-5" aria-hidden />
    case 'chat':
      return <MessageSquareText className="h-5 w-5" aria-hidden />
    case 'audit':
      return <History className="h-5 w-5" aria-hidden />
    case 'activity':
      return <Activity className="h-5 w-5" aria-hidden />
    case 'bell':
      return <BellRing className="h-5 w-5" aria-hidden />
    case 'clients':
      return <Contact className="h-5 w-5" aria-hidden />
    case 'notes':
      return <NotebookPen className="h-5 w-5" aria-hidden />
    case 'dumbbell':
      return <Dumbbell className="h-5 w-5" aria-hidden />
    case 'ticket':
      return <Ticket className="h-5 w-5" aria-hidden />
    case 'wallet':
      return <Wallet className="h-5 w-5" aria-hidden />
    case 'reports':
      return <BarChart3 className="h-5 w-5" aria-hidden />
    case 'gift':
      return <Gift className="h-5 w-5" aria-hidden />
    case 'user':
      return <User className="h-5 w-5" aria-hidden />
    case 'admin':
      return <ShieldCheck className="h-5 w-5" aria-hidden />
    default:
      return <LayoutGrid className="h-5 w-5" aria-hidden />
  }
}

function DashboardShell({
  session,
  children,
}: {
  session: SessionUser
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { businesses, activeBusiness, myRole, loadingWorkspaces } = useWorkspace()
  const [copiedSlug, setCopiedSlug] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    setDrawerOpen(false)
  }, [pathname])

  const handleLogout = async () => {
    await logoutClient()
    router.replace('/auth')
  }

  const handleCopyStorefrontLink = async () => {
    if (!activeBusiness?.slug) return
    const url = `${window.location.origin}/${activeBusiness.slug}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedSlug(true)
      window.setTimeout(() => setCopiedSlug(false), 1800)
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname.startsWith(href)

  const hasAnyBusiness = businesses.length > 0
  const safePersonalHrefs = new Set([
    '/dashboard',
    '/dashboard/bookings',
    '/dashboard/availability',
    '/dashboard/profile',
    '/settings/notifications',
  ])
  const baseNav = NAV.filter((item) => {
    if (loadingWorkspaces) {
      return safePersonalHrefs.has(item.href)
    }
    if (!hasAnyBusiness) {
      return (
        item.href === '/dashboard' ||
        item.href === '/dashboard/businesses' ||
        item.href === '/dashboard/bookings' ||
        item.href === '/dashboard/availability' ||
        item.href === '/dashboard/referrals' ||
        item.href === '/dashboard/profile' ||
        item.href.startsWith('/settings/')
      )
    }
    return canAccessDashboardRoute(item.href, myRole, { hasAnyBusiness })
  })

  const navItems =
    session.platformRole === 'SUPER_ADMIN'
      ? [...baseNav, { href: '/admin', label: 'مدیریت کل', icon: 'admin' }]
      : baseNav

  const routeAllowed =
    loadingWorkspaces ||
    session.platformRole === 'SUPER_ADMIN' ||
    canAccessDashboardRoute(pathname, myRole, { hasAnyBusiness })

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-right text-slate-900 rtl">
      {/* Mobile & Tablet top bar */}
      <div className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/95 backdrop-blur lg:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="باز کردن منو"
              aria-expanded={drawerOpen}
              data-testid="mobile-nav-open-btn"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
            >
              <Menu className="h-5 w-5" aria-hidden />
            </button>
            <a href="/" className="flex shrink-0 items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-xs font-bold text-white">
                ت
              </span>
              <span className="hidden text-sm font-bold sm:inline">
                time-table<span className="text-primary">.ir</span>
              </span>
            </a>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <WorkspaceSwitcher compact />
            <button
              type="button"
              onClick={handleLogout}
              className="hidden h-9 items-center rounded-lg px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 sm:inline-flex"
            >
              خروج
            </button>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Slide-in Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی داشبورد">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative flex h-full w-[min(19rem,86vw)] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-4">
              <a href="/" className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
                  ت
                </span>
                <span className="text-base font-bold">
                  time-table<span className="text-primary">.ir</span>
                </span>
              </a>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="بستن منو"
                data-testid="mobile-nav-close-btn"
                className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="space-y-2 border-b border-slate-100 p-4">
              <WorkspaceSwitcher />
              <p className="truncate text-[11px] text-slate-500">
                {session.name || <bdi>{session.phoneNumber}</bdi>}
              </p>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive(item.href)
                      ? 'bg-primary/10 text-primary'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <NavIcon name={item.icon} />
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="space-y-2 border-t border-slate-100 p-3">
              <a
                href="/onboarding"
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" aria-hidden />
                راه‌اندازی کسب‌وکار جدید
              </a>
              {activeBusiness?.slug ? (
                <div className="flex items-center gap-1.5">
                  <a
                    href={`/${encodeURIComponent(activeBusiness.slug)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                    <span className="truncate">صفحهٔ رزرو عمومی</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyStorefrontLink}
                    title="کپی لینک صفحهٔ رزرو"
                    aria-label="کپی لینک صفحهٔ رزرو"
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-primary"
                  >
                    {copiedSlug ? (
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                </div>
              ) : (
                <a
                  href="/book/demo"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  مشاهدهٔ صفحهٔ رزرو نمونه
                </a>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
              >
                <LogOut className="h-5 w-5" aria-hidden />
                خروج
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-l border-slate-200/80 bg-white lg:flex">
          <div className="space-y-3 border-b border-slate-100 p-4">
            <a href="/" className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
                ت
              </span>
              <span className="text-base font-bold">
                time-table<span className="text-primary">.ir</span>
              </span>
            </a>
            <WorkspaceSwitcher />
            <p className="truncate text-[11px] text-slate-500">
              {session.name || <bdi>{session.phoneNumber}</bdi>}
            </p>
          </div>

          <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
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

          <div className="space-y-2 border-t border-slate-100 p-3">
            <a
              href="/onboarding"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" aria-hidden />
              راه‌اندازی کسب‌وکار جدید
            </a>
            {activeBusiness?.slug ? (
              <div className="flex items-center gap-1.5">
                <a
                  href={`/${encodeURIComponent(activeBusiness.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  data-testid="sidebar-storefront-link"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                  <span className="truncate">صفحهٔ رزرو عمومی</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyStorefrontLink}
                  title="کپی لینک صفحهٔ رزرو"
                  aria-label="کپی لینک صفحهٔ رزرو"
                  data-testid="sidebar-copy-link-btn"
                  className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-primary"
                >
                  {copiedSlug ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden />
                  )}
                </button>
              </div>
            ) : (
              <a
                href="/book/demo"
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                مشاهدهٔ صفحهٔ رزرو نمونه
              </a>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
            >
              <LogOut className="h-5 w-5" aria-hidden />
              خروج
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          <div className="mx-auto w-full max-w-5xl">
            <PendingInvitesBanner />
            {routeAllowed ? children : <AccessDenied />}
          </div>
        </main>
      </div>
    </div>
  )
}

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [loading, setLoading] = useState(true)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    let active = true
    fetchCurrentSession().then((user) => {
      if (!active) return
      if (!user) {
        router.replace('/auth')
        return
      }
      setSession(user)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [router, pathname])

  if (loading || !session) return null

  return (
    <WorkspaceProvider>
      <DashboardShell session={session}>{children}</DashboardShell>
    </WorkspaceProvider>
  )
}
