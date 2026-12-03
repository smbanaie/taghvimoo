// src/app/api/auth/test-accounts/route.ts
// GET /api/auth/test-accounts -> Lists test accounts for one-click password login (test mode only).
import { NextResponse } from 'next/server'
import { isTestLoginEnabled, listPublicTestAccountsForUi } from '@/lib/auth/test-accounts'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!isTestLoginEnabled()) {
    return NextResponse.json(
      { enabled: false, accounts: [] },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json(
    {
      enabled: true,
      otpBypassedForTest: true,
      accounts: listPublicTestAccountsForUi(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
