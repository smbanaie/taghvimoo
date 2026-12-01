// src/app/dashboard/referrals/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Gift, MessageCircle, Send, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface RewardItem {
  id: string
  referredPhoneMasked: string
  triggerEvent: string
  rewardType: string
  rewardValue: number
  status: string
  createdAt: string
}

interface ReferralSummary {
  referralCode: string
  alreadyReferred: boolean
  rewards: RewardItem[]
  stats: {
    invitedCount: number
    pendingCount: number
    grantedCount: number
    grantedValueToman: number
  }
}

export default function ReferralsDashboardPage() {
  const [data, setData] = useState<ReferralSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [claimCode, setClaimCode] = useState('')
  const [claiming, setClaiming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/referrals', { credentials: 'include' })
      const json = await res.json()
      if (res.ok) setData(json)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  const handleCopy = async () => {
    if (!data) return
    try {
      await navigator.clipboard.writeText(data.referralCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard restrictions
    }
  }

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!claimCode.trim()) return
    setClaiming(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ referralCode: claimCode.trim().toUpperCase() }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'کد معرفی معتبر نیست.')
        return
      }
      setData(json)
      setClaimCode('')
      setNotice('کد معرفی با موفقیت ثبت شد! پس از اولین پرداخت، پاداش فعال می‌شود.')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setClaiming(false)
    }
  }

  if (loading || !data) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/auth?ref=${encodeURIComponent(data.referralCode)}`
      : `https://time-table.ir/auth?ref=${encodeURIComponent(data.referralCode)}`
  const shareText = encodeURIComponent(
    `با کد معرفی ${data.referralCode} در time-table.ir ثبت‌نام کنید و پاداش بگیرید: ${shareUrl}`,
  )

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{fa.referrals.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{fa.referrals.subtitle}</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {/* Referral code box inspired by t1.png */}
      <div className="surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">{fa.referrals.yourCodeLabel}</p>
            <p
              className="font-mono text-2xl font-bold tracking-[0.28em] text-slate-900"
              dir="ltr"
              data-testid="my-referral-code"
            >
              {data.referralCode}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleCopy}
            className="whitespace-nowrap"
            data-testid="copy-referral-btn"
          >
            {copied ? (
              <>
                <Check className="ml-1.5 h-4 w-4 text-emerald-600" aria-hidden />
                {fa.referrals.copiedCode}
              </>
            ) : (
              <>
                <Copy className="ml-1.5 h-4 w-4" aria-hidden />
                {fa.referrals.copyCode}
              </>
            )}
          </Button>
        </div>
        <p className="mt-4 text-xs leading-6 text-slate-500">{fa.referrals.sharePrompt}</p>
      </div>

      {/* Share box */}
      <div className="surface p-6 text-center">
        <p className="flex items-center justify-center gap-2 text-sm font-bold text-slate-800">
          <Share2 className="h-4 w-4 text-primary" aria-hidden />
          {fa.referrals.shareToFriends}
        </p>
        <div className="mt-4 flex items-center justify-center gap-3">
          <a
            href={`https://wa.me/?text=${shareText}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="اشتراک در واتساپ"
            className="grid h-11 w-11 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:border-primary hover:text-primary"
          >
            <MessageCircle className="h-5 w-5" aria-hidden />
          </a>
          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${shareText}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="اشتراک در تلگرام"
            className="grid h-11 w-11 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:border-primary hover:text-primary"
          >
            <Send className="h-5 w-5" aria-hidden />
          </a>
          <a
            href={`https://twitter.com/intent/tweet?text=${shareText}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="اشتراک در شبکه ایکس"
            className="grid h-11 w-11 place-items-center rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 transition hover:border-primary hover:text-primary"
          >
            X
          </a>
        </div>
      </div>

      {/* Claim code if user wasn't referred yet */}
      {!data.alreadyReferred && (
        <form onSubmit={handleClaim} className="surface p-5">
          <p className="text-xs font-bold text-slate-800">کد معرفی از دوستان دارید؟</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              dir="ltr"
              value={claimCode}
              onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
              placeholder="TTXXXXXX"
              className="field max-w-xs font-mono uppercase"
              data-testid="claim-referral-input"
            />
            <Button type="submit" disabled={claiming} data-testid="claim-referral-btn">
              {claiming ? 'در حال ثبت...' : 'ثبت کد معرفی'}
            </Button>
          </div>
        </form>
      )}

      {/* Rewards section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">{fa.referrals.rewardsTitle}</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            دعوت‌های ثبت‌شده: {toPersianDigits(String(data.stats.invitedCount))}
          </span>
        </div>

        {data.rewards.length === 0 ? (
          <div className="surface p-10 text-center">
            <Gift className="mx-auto h-9 w-9 text-slate-400" aria-hidden />
            <p className="mt-3 text-sm text-slate-500">{fa.referrals.emptyRewards}</p>
          </div>
        ) : (
          <div className="table-shell overflow-x-auto">
            <table className="w-full">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3 text-right font-medium">کاربر معرفی‌شده</th>
                  <th className="px-5 py-3 text-right font-medium">پاداش</th>
                  <th className="px-5 py-3 text-right font-medium">وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {data.rewards.map((r) => (
                  <tr key={r.id} className="table-row">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700" dir="ltr">
                      {r.referredPhoneMasked}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-bold text-emerald-700 tabular-nums">
                      {toPersianDigits(new Intl.NumberFormat('en-US').format(r.rewardValue))} تومان
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold">
                      <span
                        className={r.status === 'GRANTED' ? 'text-emerald-700' : 'text-amber-700'}
                      >
                        {r.status === 'GRANTED' ? 'واریزشده' : 'در انتظار اولین پرداخت'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
