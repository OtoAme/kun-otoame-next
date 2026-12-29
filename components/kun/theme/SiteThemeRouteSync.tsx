'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { syncKunSiteThemeFromStorage } from '~/hooks/useKunSiteTheme'
import { syncKunStarfieldFromStorage } from '~/hooks/useKunStarfield'

export const SiteThemeRouteSync = () => {
  const pathname = usePathname()

  useEffect(() => {
    syncKunSiteThemeFromStorage()
    syncKunStarfieldFromStorage()
  }, [pathname])

  return null
}
