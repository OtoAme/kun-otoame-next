import {
  KUN_SITE_THEME_COOKIE_MAX_AGE_SECONDS,
  KUN_SITE_THEME_COOKIE_PATH,
  KUN_SITE_THEME_COOKIE_SAME_SITE
} from '~/constants/theme'

/**
 * Dark-mode starfield layer. `overlay` draws above the page content,
 * `background` draws between the theme background and the content, and
 * `off` stops drawing. The choice is a browser preference saved like the
 * site theme: localStorage plus a cookie with the theme cookie attributes.
 */
export const KUN_STARFIELD_MODES = ['overlay', 'background', 'off'] as const

export type KunStarfieldMode = (typeof KUN_STARFIELD_MODES)[number]

export const DEFAULT_KUN_STARFIELD_MODE =
  'background' satisfies KunStarfieldMode
export const KUN_STARFIELD_STORAGE_KEY = 'kun-starfield'
export const KUN_STARFIELD_CHANGE_EVENT = 'kun-starfield-change'
export const KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS =
  KUN_SITE_THEME_COOKIE_MAX_AGE_SECONDS
export const KUN_STARFIELD_COOKIE_PATH = KUN_SITE_THEME_COOKIE_PATH
export const KUN_STARFIELD_COOKIE_SAME_SITE = KUN_SITE_THEME_COOKIE_SAME_SITE

export const isKunStarfieldMode = (
  value: unknown
): value is KunStarfieldMode => {
  return (
    typeof value === 'string' &&
    KUN_STARFIELD_MODES.includes(value as KunStarfieldMode)
  )
}

export const resolveKunStarfieldMode = (value: unknown): KunStarfieldMode => {
  return isKunStarfieldMode(value) ? value : DEFAULT_KUN_STARFIELD_MODE
}

export const readKunStarfieldCookie = (
  cookieString: string | null | undefined
): KunStarfieldMode | undefined => {
  if (!cookieString) {
    return undefined
  }

  const prefix = `${KUN_STARFIELD_STORAGE_KEY}=`
  const cookieEntry = cookieString
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))

  if (!cookieEntry) {
    return undefined
  }

  const rawValue = cookieEntry.slice(prefix.length)

  let decodedValue = rawValue
  try {
    decodedValue = decodeURIComponent(rawValue)
  } catch (_) {
    // A malformed escape is checked as the raw value and then rejected.
  }

  return isKunStarfieldMode(decodedValue) ? decodedValue : undefined
}

export const serializeKunStarfieldCookie = (
  mode: KunStarfieldMode,
  secure = false
) => {
  return [
    `${KUN_STARFIELD_STORAGE_KEY}=${encodeURIComponent(mode)}`,
    `Path=${KUN_STARFIELD_COOKIE_PATH}`,
    `Max-Age=${KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS}`,
    `SameSite=${KUN_STARFIELD_COOKIE_SAME_SITE}`,
    secure ? 'Secure' : undefined
  ]
    .filter(Boolean)
    .join('; ')
}
