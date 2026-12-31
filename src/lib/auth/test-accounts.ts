// src/lib/auth/test-accounts.ts
// Pre-configured test accounts for local/preview testing (OTP disabled in test mode).
// Disabled unconditionally in production; requires ALLOW_TEST_ACCOUNTS=1 otherwise.
import crypto from 'node:crypto'
import { normalizeDigits } from '@/lib/jalali/adapter'

export type TestAccountCategory = 'ADMIN' | 'BUSINESS' | 'CUSTOMER'

export interface TestAccountDefinition {
  id: string
  username: string
  phoneNumber: string
  displayPhone: string
  name: string
  category: TestAccountCategory
  roleLabel: string
  businessName: string | null
  businessSlug: string | null
  platformRole: 'SUPER_ADMIN' | 'USER'
  defaultRedirect: string
  password: string
}

interface StoredAccountEntry {
  def: TestAccountDefinition
  salt: string
  passwordHash: Buffer
}

function hashWithSalt(password: string, salt: string): Buffer {
  return crypto.scryptSync(password, salt, 64)
}

const RAW_TEST_ACCOUNTS: TestAccountDefinition[] = [
  // ---- Super Admin (System Panel) ----
  {
    id: 'seed-super-admin',
    username: 'admin',
    phoneNumber: '+989120000000',
    displayPhone: '۰۹۱۲۰۰۰۰۰۰۰',
    name: 'مدیر ارشد سامانه (سوپرادمین)',
    category: 'ADMIN',
    roleLabel: 'ادمین کل پلتفرم · تنظیم کارمزد، تسویه و گزارش‌های کل',
    businessName: 'کنسول مدیریت کل time-table.ir',
    businessSlug: null,
    platformRole: 'SUPER_ADMIN',
    defaultRedirect: '/admin',
    password: process.env.TEST_ADMIN_PASS || 'Admin@1405',
  },

  // ---- Business Owners & Staff ----
  {
    id: 'seed-owner-salon',
    username: 'salon',
    phoneNumber: '+989121112233',
    displayPhone: '۰۹۱۲۱۱۱۲۲۳۳',
    name: 'آرش رضایی',
    category: 'BUSINESS',
    roleLabel: 'مالک دو کسب‌وکار (فرشته + نیاوران) · تست جابه‌جایی سریع',
    businessName: 'استودیو پیرایش و زیبایی فرشته',
    businessSlug: 'barbershop-farsi',
    platformRole: 'USER',
    defaultRedirect: '/dashboard',
    password: process.env.TEST_SALON_PASS || 'Salon@1405',
  },
  {
    id: 'seed-admin-salon-partner',
    username: 'admin2',
    phoneNumber: '+989121112235',
    displayPhone: '۰۹۱۲۱۱۱۲۲۳۵',
    name: 'پریسا شاکری',
    category: 'BUSINESS',
    roleLabel: 'مدیر همکار (ادمین دوم) · مدیریت مالی، تیم و شعبه‌ها',
    businessName: 'استودیو پیرایش و زیبایی فرشته',
    businessSlug: 'barbershop-farsi',
    platformRole: 'USER',
    defaultRedirect: '/dashboard',
    password: process.env.TEST_ADMIN2_PASS || 'Admin2@1405',
  },
  {
    id: 'seed-staff-kian',
    username: 'kian',
    phoneNumber: '+989121112234',
    displayPhone: '۰۹۱۲۱۱۱۲۲۳۴',
    name: 'کیان مرادی',
    category: 'BUSINESS',
    roleLabel: 'متخصص (پرسنل) · فید و استایل ریش',
    businessName: 'استودیو پیرایش و زیبایی فرشته',
    businessSlug: 'barbershop-farsi',
    platformRole: 'USER',
    defaultRedirect: '/dashboard/bookings',
    password: process.env.TEST_STAFF_PASS || 'Staff@1405',
  },
  {
    id: 'seed-owner-dental',
    username: 'dental',
    phoneNumber: '+989123334455',
    displayPhone: '۰۹۱۲۳۳۳۴۴۵۵',
    name: 'دکتر مریم راد',
    category: 'BUSINESS',
    roleLabel: 'مالک کلینیک · دو شعبه سعادت‌آباد و جردن',
    businessName: 'کلینیک دندانپزشکی دکتر راد',
    businessSlug: 'dr-rad-dental',
    platformRole: 'USER',
    defaultRedirect: '/dashboard',
    password: process.env.TEST_DENTAL_PASS || 'Dental@1405',
  },
  {
    id: 'seed-staff-sharifi',
    username: 'sharifi',
    phoneNumber: '+989123334456',
    displayPhone: '۰۹۱۲۳۳۳۴۴۵۶',
    name: 'دکتر سهراب شریفی',
    category: 'BUSINESS',
    roleLabel: 'پزشک شعبه جردن · جراح و متخصص ایمپلنت',
    businessName: 'کلینیک دندانپزشکی دکتر راد',
    businessSlug: 'dr-rad-dental',
    platformRole: 'USER',
    defaultRedirect: '/dashboard/bookings',
    password: process.env.TEST_STAFF_PASS || 'Staff@1405',
  },
  {
    id: 'seed-manager-dental-saadat',
    username: 'manager',
    phoneNumber: '+989123334457',
    displayPhone: '۰۹۱۲۳۳۳۴۴۵۷',
    name: 'مهرداد توکلی',
    category: 'BUSINESS',
    roleLabel: 'مدیر شعبه (محدود به سعادت‌آباد) · بدون دسترسی مالی',
    businessName: 'کلینیک دندانپزشکی دکتر راد',
    businessSlug: 'dr-rad-dental',
    platformRole: 'USER',
    defaultRedirect: '/dashboard/bookings',
    password: process.env.TEST_MANAGER_PASS || 'Manager@1405',
  },
  {
    id: 'seed-operator-dental-saadat',
    username: 'operator',
    phoneNumber: '+989123334458',
    displayPhone: '۰۹۱۲۳۳۳۴۴۵۸',
    name: 'یلدا فرهادی',
    category: 'BUSINESS',
    roleLabel: 'اپراتور پذیرش (محدود به سعادت‌آباد) · نوبت‌ها و صندوق پیام',
    businessName: 'کلینیک دندانپزشکی دکتر راد',
    businessSlug: 'dr-rad-dental',
    platformRole: 'USER',
    defaultRedirect: '/dashboard/bookings',
    password: process.env.TEST_OPERATOR_PASS || 'Operator@1405',
  },
  {
    id: 'seed-owner-data',
    username: 'sepahram',
    phoneNumber: '+989127778899',
    displayPhone: '۰۹۱۲۷۷۷۸۸۹۹',
    name: 'مهندس مجتبی بنائی',
    category: 'BUSINESS',
    roleLabel: 'مالک استودیو مشاوره · فرم نیازسنجی و تایید مدیر',
    businessName: 'استودیو مشاوره زیرساخت داده سپهرام',
    businessSlug: 'sepahram-data',
    platformRole: 'USER',
    defaultRedirect: '/dashboard',
    password: process.env.TEST_DATA_PASS || 'Data@1405',
  },
  {
    id: 'seed-owner-gym',
    username: 'oxygen',
    phoneNumber: '+989131115500',
    displayPhone: '۰۹۱۳۱۱۱۵۵۰۰',
    name: 'مربی سارا نوری',
    category: 'BUSINESS',
    roleLabel: 'مالک باشگاه · کلاس گروهی و بسته‌های عضویت',
    businessName: 'باشگاه تندرستی و پیلاتس اکسیژن',
    businessSlug: 'oxygen-pilates-club',
    platformRole: 'USER',
    defaultRedirect: '/dashboard',
    password: process.env.TEST_GYM_PASS || 'Gym@1405',
  },
  {
    id: 'seed-owner-private',
    username: 'private',
    phoneNumber: '+989171002030',
    displayPhone: '۰۹۱۷۱۰۰۲۰۳۰',
    name: 'دکتر کاوه پارسا',
    category: 'BUSINESS',
    roleLabel: 'مالک صفحه خصوصی · فقط از طریق لینک مستقیم',
    businessName: 'مشاوره خصوصی هیئت‌مدیره',
    businessSlug: 'private-exec-coaching',
    platformRole: 'USER',
    defaultRedirect: '/dashboard',
    password: process.env.TEST_EXEC_PASS || 'Exec@1405',
  },

  // ---- Customers (Regular Users) ----
  {
    id: 'seed-customer-sara',
    username: 'sara',
    phoneNumber: '+989123456788',
    displayPhone: '۰۹۱۲۳۴۵۶۷۸۸',
    name: 'سارا محمدی',
    category: 'CUSTOMER',
    roleLabel: 'کاربر تست (مشتری) · رزرو، تغییر زمان و صندوق پیام',
    businessName: null,
    businessSlug: null,
    platformRole: 'USER',
    defaultRedirect: '/account',
    password: process.env.TEST_USER_PASS || 'User@1405',
  },
  {
    id: 'seed-customer-ali',
    username: 'ali',
    phoneNumber: '+989124445566',
    displayPhone: '۰۹۱۲۴۴۴۵۵۶۶',
    name: 'علی حسینی',
    category: 'CUSTOMER',
    roleLabel: 'کاربر تست (مشتری) · نوبت‌های من و کد تخفیف',
    businessName: null,
    businessSlug: null,
    platformRole: 'USER',
    defaultRedirect: '/account',
    password: process.env.TEST_USER_PASS || 'User@1405',
  },
  {
    id: 'seed-customer-negar',
    username: 'negar',
    phoneNumber: '+989125556677',
    displayPhone: '۰۹۱۲۵۵۵۶۶۷۷',
    name: 'نگار کریمی',
    category: 'CUSTOMER',
    roleLabel: 'کاربر تست (مشتری) · اشتراک باشگاه و نوبت‌ها',
    businessName: null,
    businessSlug: null,
    platformRole: 'USER',
    defaultRedirect: '/account',
    password: process.env.TEST_USER_PASS || 'User@1405',
  },
]

const HASHED_ENTRIES: StoredAccountEntry[] = RAW_TEST_ACCOUNTS.map((def) => {
  const salt = `tt-test-${def.id}`
  return {
    def,
    salt,
    passwordHash: hashWithSalt(def.password, salt),
  }
})

export function isTestLoginEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    if (
      process.env.ENABLE_TEST_LOGIN === 'true' ||
      process.env.ALLOW_TEST_ACCOUNTS === '1'
    ) {
      console.error(
        '[SECURITY] Test login flags are ignored in production mode.',
      )
    }
    return false
  }
  return process.env.ALLOW_TEST_ACCOUNTS === '1'
}

export function normalizeLoginIdentifierToPhone(identifier: string): string | null {
  const cleaned = normalizeDigits(identifier).trim().replace(/\s+/g, '')
  if (/^09\d{9}$/.test(cleaned)) {
    return `+98${cleaned.slice(1)}`
  }
  if (/^\+989\d{9}$/.test(cleaned)) {
    return cleaned
  }
  if (/^989\d{9}$/.test(cleaned)) {
    return `+${cleaned}`
  }
  return null
}

export function listSeededTestUsersForStore(): TestAccountDefinition[] {
  return RAW_TEST_ACCOUNTS
}

export function listPublicTestAccountsForUi(): Array<
  Omit<TestAccountDefinition, 'id' | 'platformRole' | 'password'> & {
    id: string
    roleBadge: 'ادمین کل' | 'کسب‌وکار' | 'کاربر'
  }
> {
  if (!isTestLoginEnabled()) return []
  return RAW_TEST_ACCOUNTS.map((acc) => ({
    id: acc.id,
    username: acc.username,
    phoneNumber: acc.phoneNumber,
    displayPhone: acc.displayPhone,
    name: acc.name,
    category: acc.category,
    roleBadge:
      acc.category === 'ADMIN'
        ? 'ادمین کل'
        : acc.category === 'BUSINESS'
          ? 'کسب‌وکار'
          : 'کاربر',
    roleLabel: acc.roleLabel,
    businessName: acc.businessName,
    businessSlug: acc.businessSlug,
    defaultRedirect: acc.defaultRedirect,
  }))
}

export function verifyTestAccountCredentials(
  identifier: string,
  password: string,
): TestAccountDefinition | null {
  if (!isTestLoginEnabled()) return null

  const normalizedId = normalizeDigits(identifier).trim().toLowerCase()
  const asPhone = normalizeLoginIdentifierToPhone(identifier)

  const entry = HASHED_ENTRIES.find(({ def }) => {
    if (def.username.toLowerCase() === normalizedId) return true
    if (asPhone && def.phoneNumber === asPhone) return true
    return false
  })

  if (!entry) return null

  const candidateHash = hashWithSalt(password, entry.salt)
  if (candidateHash.length !== entry.passwordHash.length) return null
  if (!crypto.timingSafeEqual(candidateHash, entry.passwordHash)) {
    return null
  }

  return entry.def
}
