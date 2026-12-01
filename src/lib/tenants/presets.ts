// src/lib/tenants/presets.ts
// Iranian business categories, preset header gallery themes, slug validation,
// and custom intake form templates.

export interface BusinessCategory {
  id: string
  nameFa: string
  shortDescription: string
  defaultPresetThemeId: string
}

export interface PresetHeaderTheme {
  id: string
  nameFa: string
  categoryId: string
  imageUrl: string | null
  gradientClass: string
  accentHex: string
}

export interface IntakeFieldTemplate {
  key: string
  labelFa: string
  fieldType: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'SELECT' | 'CHECKBOX'
  options?: string[]
  isRequired: boolean
}

export const BUSINESS_CATEGORIES: BusinessCategory[] = [
  {
    id: 'salon',
    nameFa: 'آرایشگاه و زیبایی',
    shortDescription: 'سالن‌های پیرایش، زیبایی، مراقبت پوست و ناخن',
    defaultPresetThemeId: 'salon-warm',
  },
  {
    id: 'dental_medical',
    nameFa: 'پزشکی و دندانپزشکی',
    shortDescription: 'مطب پزشکان، کلینیک‌های دندانپزشکی و فیزیوتراپی',
    defaultPresetThemeId: 'dental-clean',
  },
  {
    id: 'tech_consulting',
    nameFa: 'مشاوره فنی و کسب‌وکار',
    shortDescription: 'مشاوره زیرساخت داده، نرم‌افزار، مالی و مدیریتی',
    defaultPresetThemeId: 'consulting-glass',
  },
  {
    id: 'counseling',
    nameFa: 'مشاوره و روانشناسی',
    shortDescription: 'کلینیک‌های روانشناسی، مشاوره خانواده و فردی',
    defaultPresetThemeId: 'emerald-calm',
  },
  {
    id: 'fitness_club',
    nameFa: 'باشگاه و ورزش',
    shortDescription: 'باشگاه بدنسازی، پیلاتس، یوگا و تمرین‌های گروهی',
    defaultPresetThemeId: 'fitness-skylight',
  },
  {
    id: 'education',
    nameFa: 'آموزش و کوچینگ',
    shortDescription: 'کلاس‌های خصوصی، تدریس تخصصی و کوچینگ شغلی',
    defaultPresetThemeId: 'slate-minimal',
  },
]

export const PRESET_HEADER_THEMES: PresetHeaderTheme[] = [
  {
    id: 'salon-warm',
    nameFa: 'استودیوی آرایش و زیبایی',
    categoryId: 'salon',
    imageUrl: '/assets/presets/salon.jpg',
    gradientClass: 'from-amber-900 via-stone-800 to-stone-900',
    accentHex: '#B45309',
  },
  {
    id: 'dental-clean',
    nameFa: 'کلینیک پزشکی و دندانپزشکی',
    categoryId: 'dental_medical',
    imageUrl: '/assets/presets/dental.jpg',
    gradientClass: 'from-sky-900 via-slate-800 to-cyan-900',
    accentHex: '#0284C7',
  },
  {
    id: 'consulting-glass',
    nameFa: 'استودیوی مشاوره تخصصی و داده',
    categoryId: 'tech_consulting',
    imageUrl: '/assets/presets/consulting.jpg',
    gradientClass: 'from-slate-900 via-blue-950 to-indigo-950',
    accentHex: '#1D4ED8',
  },
  {
    id: 'fitness-skylight',
    nameFa: 'باشگاه ورزشی و تندرستی',
    categoryId: 'fitness_club',
    imageUrl: '/assets/presets/fitness.jpg',
    gradientClass: 'from-emerald-950 via-stone-900 to-neutral-900',
    accentHex: '#059669',
  },
  {
    id: 'emerald-calm',
    nameFa: 'آرامش سبز (مناسب مشاوره و سلامت)',
    categoryId: 'counseling',
    imageUrl: null,
    gradientClass: 'from-emerald-800 via-teal-800 to-slate-900',
    accentHex: '#0F766E',
  },
  {
    id: 'slate-minimal',
    nameFa: 'مینیمال حرفه‌ای (سرمه‌ای مدرن)',
    categoryId: 'education',
    imageUrl: null,
    gradientClass: 'from-slate-900 via-slate-800 to-blue-900',
    accentHex: '#2563EB',
  },
]

export const IRAN_CITIES = [
  'تهران',
  'اصفهان',
  'شیراز',
  'مشهد',
  'تبریز',
  'کرج',
  'رشت',
  'یزد',
  'آنلاین (سراسر ایران)',
]

export const RESERVED_SLUGS = new Set([
  'api',
  'auth',
  'dashboard',
  'admin',
  'onboarding',
  'book',
  'account',
  'assets',
  '_next',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
  'login',
  'register',
  'settings',
  'search',
])

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function isValidBusinessSlug(slug: string): boolean {
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return false
  if (RESERVED_SLUGS.has(slug)) return false
  return true
}

export function getCategoryById(categoryId?: string | null): BusinessCategory | null {
  if (!categoryId) return null
  return BUSINESS_CATEGORIES.find((c) => c.id === categoryId) ?? null
}

export function getPresetThemeById(themeId?: string | null): PresetHeaderTheme {
  return (
    PRESET_HEADER_THEMES.find((t) => t.id === themeId) ??
    PRESET_HEADER_THEMES[2]
  )
}

export function resolveHeaderVisual(business: {
  headerType?: 'CUSTOM' | 'PRESET'
  headerImageUrl?: string | null
  presetThemeId?: string | null
  categoryId?: string | null
}): { imageUrl: string | null; theme: PresetHeaderTheme } {
  const defaultThemeId = getCategoryById(business.categoryId)?.defaultPresetThemeId
  const theme = getPresetThemeById(business.presetThemeId || defaultThemeId)
  if (business.headerType === 'CUSTOM' && business.headerImageUrl) {
    return { imageUrl: business.headerImageUrl, theme }
  }
  return { imageUrl: theme.imageUrl, theme }
}

export const INTAKE_TEMPLATES: Record<string, { nameFa: string; fields: IntakeFieldTemplate[] }> = {
  data_infra: {
    nameFa: 'مشاوره زیرساخت داده',
    fields: [
      {
        key: 'current_stack',
        labelFa: 'استک فعلی فناوری (مثلاً Kafka، Spark، Postgres، ClickHouse)',
        fieldType: 'TEXT',
        isRequired: true,
      },
      {
        key: 'current_problem',
        labelFa: 'شرح کوتاه مشکل یا نیاز فعلی شما',
        fieldType: 'TEXTAREA',
        isRequired: true,
      },
      {
        key: 'urgency',
        labelFa: 'سطح فوریت پروژه',
        fieldType: 'SELECT',
        options: ['فوری (این هفته)', 'کوتاه‌مدت (یک‌ماهه)', 'برنامه‌ریزی میان‌مدت'],
        isRequired: true,
      },
    ],
  },
  medical_dental: {
    nameFa: 'پذیرش کلینیک و دندانپزشکی',
    fields: [
      {
        key: 'chief_complaint',
        labelFa: 'علت مراجعه یا شرح مشکل',
        fieldType: 'TEXTAREA',
        isRequired: true,
      },
      {
        key: 'has_allergy',
        labelFa: 'حساسیت دارویی یا بیماری زمینه‌ای',
        fieldType: 'TEXT',
        isRequired: false,
      },
    ],
  },
}
