// src/lib/payments/gateway.ts
// Pluggable ZarinPal / IDPay / Sandbox payment gateway adapter.
// Secrets stay strictly server-side via process.env.

import type { PaymentGatewayKind } from '@/lib/finance/types'

export interface InitiateGatewayResult {
  authority: string
  paymentUrl: string
  mode: 'ZARINPAL_LIVE' | 'IDPAY_LIVE' | 'SANDBOX'
}

export interface VerifyGatewayResult {
  verified: boolean
  refId: string
}

export function resolveConfiguredGateway(requested?: string): PaymentGatewayKind {
  const upper = (requested || process.env.PAYMENT_GATEWAY || 'ZARINPAL').toUpperCase()
  if (upper === 'IDPAY') return 'IDPAY'
  if (upper === 'CASH') return 'CASH'
  return 'ZARINPAL'
}

export async function initiateGatewayPayment(params: {
  gateway: PaymentGatewayKind
  amountToman: number
  description: string
  callbackUrl: string
  phoneNumber?: string
}): Promise<InitiateGatewayResult> {
  const authority = `TT-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomUUID()
    .slice(0, 8)
    .toUpperCase()}`

  // Real ZarinPal v4 REST integration when ZARINPAL_MERCHANT_ID is configured
  const zarinpalMerchant = process.env.ZARINPAL_MERCHANT_ID?.trim()
  if (params.gateway === 'ZARINPAL' && zarinpalMerchant) {
    try {
      const res = await fetch('https://api.zarinpal.com/pg/v4/payment/request.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchant_id: zarinpalMerchant,
          amount: params.amountToman * 10, // ZarinPal expects Rials
          callback_url: params.callbackUrl,
          description: params.description,
          metadata: params.phoneNumber ? { mobile: params.phoneNumber } : undefined,
        }),
      })
      const json = await res.json().catch(() => null)
      const liveAuth = json?.data?.authority
      if (res.ok && liveAuth) {
        return {
          authority: liveAuth,
          paymentUrl: `https://www.zarinpal.com/pg/StartPay/${liveAuth}`,
          mode: 'ZARINPAL_LIVE',
        }
      }
    } catch (err) {
      console.error('ZarinPal initiate fallback to sandbox:', err)
    }
  }

  // Real IDPay REST integration when IDPAY_API_KEY is configured
  const idpayKey = process.env.IDPAY_API_KEY?.trim()
  if (params.gateway === 'IDPAY' && idpayKey) {
    try {
      const res = await fetch('https://api.idpay.ir/v1.1/payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': idpayKey,
        },
        body: JSON.stringify({
          order_id: authority,
          amount: params.amountToman * 10,
          callback: params.callbackUrl,
          desc: params.description,
          phone: params.phoneNumber,
        }),
      })
      const json = await res.json().catch(() => null)
      if (res.ok && json?.id && json?.link) {
        return {
          authority: String(json.id),
          paymentUrl: String(json.link),
          mode: 'IDPAY_LIVE',
        }
      }
    } catch (err) {
      console.error('IDPay initiate fallback to sandbox:', err)
    }
  }

  // Built-in interactive sandbox checkout page for preview/testing
  return {
    authority,
    paymentUrl: `/pay/${encodeURIComponent(authority)}`,
    mode: 'SANDBOX',
  }
}

export async function verifyGatewayPayment(params: {
  gateway: PaymentGatewayKind
  authority: string
  amountToman: number
  status?: string
}): Promise<VerifyGatewayResult> {
  if (params.status && params.status.toUpperCase() === 'NOK') {
    return { verified: false, refId: '' }
  }

  const zarinpalMerchant = process.env.ZARINPAL_MERCHANT_ID?.trim()
  if (
    params.gateway === 'ZARINPAL' &&
    zarinpalMerchant &&
    !params.authority.startsWith('TT-')
  ) {
    try {
      const res = await fetch('https://api.zarinpal.com/pg/v4/payment/verify.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchant_id: zarinpalMerchant,
          amount: params.amountToman * 10,
          authority: params.authority,
        }),
      })
      const json = await res.json().catch(() => null)
      const code = json?.data?.code
      if (res.ok && (code === 100 || code === 101)) {
        return { verified: true, refId: String(json.data.ref_id || params.authority) }
      }
      return { verified: false, refId: '' }
    } catch (err) {
      console.error('ZarinPal verify error:', err)
      return { verified: false, refId: '' }
    }
  }

  const idpayKey = process.env.IDPAY_API_KEY?.trim()
  if (params.gateway === 'IDPAY' && idpayKey && !params.authority.startsWith('TT-')) {
    try {
      const res = await fetch('https://api.idpay.ir/v1.1/payment/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': idpayKey,
        },
        body: JSON.stringify({
          id: params.authority,
          order_id: params.authority,
        }),
      })
      const json = await res.json().catch(() => null)
      if (res.ok && (json?.status === 100 || json?.status === 101 || json?.status === 200)) {
        return { verified: true, refId: String(json.track_id || params.authority) }
      }
      return { verified: false, refId: '' }
    } catch (err) {
      console.error('IDPay verify error:', err)
      return { verified: false, refId: '' }
    }
  }

  // Sandbox deterministic refId derived from authority for idempotency
  const suffix = params.authority.replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase()
  return {
    verified: true,
    refId: `REF-${suffix || '100001'}`,
  }
}
