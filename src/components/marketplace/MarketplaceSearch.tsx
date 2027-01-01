// src/components/marketplace/MarketplaceSearch.tsx
'use client'

import { useState } from 'react'
import Image from 'next/image'
import { motion } from 'motion/react'
import { ArrowLeft, MapPin, Search, SlidersHorizontal } from 'lucide-react'
import { BUSINESS_CATEGORIES, IRAN_CITIES } from '@/lib/tenants/presets'
import { toPersianDigits } from '@/lib/jalali/adapter'
import type { PublicBusinessCard } from '@/lib/tenants/types'
import { fa } from '@/lib/translations/fa'

interface MarketplaceSearchProps {
  initialBusinesses: PublicBusinessCard[]
}

export function MarketplaceSearch({ initialBusinesses }: MarketplaceSearchProps) {
  const [businesses, setBusinesses] = useState<PublicBusinessCard[]>(initialBusinesses)
  const [q, setQ] = useState('')
  const [city, setCity] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSearch = async (
    nextQ = q,
    nextCity = city,
    nextCategory = categoryId,
  ) => {
    setLoading(true)
    try {
      const sp = new URLSearchParams()
      if (nextQ.trim()) sp.set('q', nextQ.trim())
      if (nextCity.trim()) sp.set('city', nextCity.trim())
      if (nextCategory.trim()) sp.set('category', nextCategory.trim())

      const res = await fetch(`/api/v1/marketplace/search?${sp.toString()}`)
      const data = await res.json()
      if (res.ok && Array.isArray(data.businesses)) {
        setBusinesses(data.businesses)
      }
    } finally {
      setLoading(false)
    }
  }

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleSearch()
  }

  return (
    <div id="marketplace" className="space-y-10">
      {/* Search Filter Bar */}
      <form
        onSubmit={onSubmit}
        data-testid="marketplace-search-form"
        className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-[0_12px_36px_-24px_rgba(15,23,42,0.22)] sm:p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_auto]">
          <div className="relative flex items-center sm:col-span-2 lg:col-span-1">
            <Search
              className="pointer-events-none absolute right-3.5 h-4 w-4 text-slate-400"
              aria-hidden
            />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={fa.marketplace.searchPlaceholder}
              data-testid="marketplace-query-input"
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/50 pe-3.5 ps-10 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary/50 focus:bg-white focus:ring-4 focus:ring-primary/10"
            />
          </div>

          <div className="relative flex items-center">
            <MapPin
              className="pointer-events-none absolute right-3.5 h-4 w-4 text-slate-400"
              aria-hidden
            />
            <select
              value={city}
              onChange={(e) => {
                setCity(e.target.value)
                handleSearch(q, e.target.value, categoryId)
              }}
              data-testid="marketplace-city-select"
              aria-label="فیلتر شهر"
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/50 pe-3.5 ps-10 text-sm text-slate-800 outline-none transition focus:border-primary/50 focus:bg-white"
            >
              <option value="">{fa.marketplace.cityPlaceholder}</option>
              {IRAN_CITIES.map((c) => (
                <option key={c} value={c === 'آنلاین (سراسر ایران)' ? 'آنلاین' : c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex items-center">
            <SlidersHorizontal
              className="pointer-events-none absolute right-3.5 h-4 w-4 text-slate-400"
              aria-hidden
            />
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value)
                handleSearch(q, city, e.target.value)
              }}
              data-testid="marketplace-category-select"
              aria-label="فیلتر دسته‌بندی"
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/50 pe-3.5 ps-10 text-sm text-slate-800 outline-none transition focus:border-primary/50 focus:bg-white"
            >
              <option value="">{fa.marketplace.allCategories}</option>
              {BUSINESS_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nameFa}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            data-testid="marketplace-search-btn"
            className="h-12 whitespace-nowrap rounded-xl bg-primary px-6 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-60 sm:col-span-2 lg:col-span-1"
          >
            {loading ? 'در حال جستجو...' : fa.marketplace.searchButton}
          </button>
        </div>
      </form>

      {/* Directory Listing */}
      <div>
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {fa.marketplace.newestBusinessesTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {fa.marketplace.newestBusinessesSubtitle}
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {toPersianDigits(String(businesses.length))} کسب‌وکار فعال
          </span>
        </div>

        {businesses.length === 0 ? (
          <div
            data-testid="marketplace-empty"
            className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center"
          >
            <p className="text-sm font-medium text-slate-600">
              {fa.marketplace.emptySearch}
            </p>
            <button
              type="button"
              onClick={() => {
                setQ('')
                setCity('')
                setCategoryId('')
                handleSearch('', '', '')
              }}
              className="mt-4 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              نمایش همه کسب‌وکارها
            </button>
          </div>
        ) : (
          <div
            className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-2"
            data-testid="marketplace-grid"
          >
            {businesses.map((biz, idx) => (
              <motion.article
                key={biz.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.2) }}
                data-testid={`business-card-${biz.slug}`}
                className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition hover:border-slate-300"
              >
                <a href={`/${biz.slug}`} className="block">
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900">
                    {biz.headerImageUrl ? (
                      <Image
                        src={biz.headerImageUrl}
                        alt={biz.name}
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        referrerPolicy="no-referrer"
                        className="object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-slate-800 to-slate-950" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                    <div className="absolute bottom-3 right-4 left-4 flex items-end justify-between text-white">
                      <span className="text-xs font-medium text-white/90">
                        {biz.categoryNameFa}
                        {biz.cities.length > 0 ? ` · ${biz.cities.join('، ')}` : ''}
                      </span>
                      <span className="text-xs font-medium text-white/90 tabular-nums" dir="ltr">
                        /{biz.slug}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900 group-hover:text-primary">
                          {biz.name}
                        </h3>
                        <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-slate-600">
                          {biz.description}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                      <span className="tabular-nums">
                        {toPersianDigits(String(biz.staffCount))} متخصص ·{' '}
                        {toPersianDigits(String(biz.branchCount))} شعبه ·{' '}
                        {toPersianDigits(String(biz.serviceCount))} خدمت
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary">
                        {fa.marketplace.bookOnlineCta}
                        <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-1" aria-hidden />
                      </span>
                    </div>
                  </div>
                </a>
              </motion.article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
