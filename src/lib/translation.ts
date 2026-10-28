import { useCallback } from 'react'

const translations: Record<string, any> = {
  fa: () => import('../lib/translations/fa').then((m) => m.fa),
}

export function useTranslation(locale: string = 'fa') {
  const t = useCallback(
    (key: string): string => {
      const parts = key.split('.')
      let value: any = translations[locale]?.()?.default || translations[locale]?.()
      // translations are ESM modules imported dynamically; handle both shapes
      return parts.reduce((obj, k) => (obj && obj[k] !== undefined ? obj[k] : key), value as any) ?? key
    },
    [locale],
  )
  return { t }
}
