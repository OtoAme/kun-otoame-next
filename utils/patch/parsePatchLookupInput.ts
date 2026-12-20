import { kunMoyuMoe } from '~/config/moyu-moe'
import { MAX_PUBLIC_PATCH_ID } from '~/constants/admin'

const reservedRoutes = new Set([
  'admin',
  'api',
  'apply',
  'auth',
  'comment',
  'company',
  'dashboard',
  'dev',
  'doc',
  'edit',
  'friend-link',
  'help',
  'issue',
  'login',
  'message',
  'moemoepoint',
  'otomegame',
  'preview',
  'ranking',
  'redirect',
  'register',
  'resource',
  'search',
  'settings',
  'shoutbox',
  'submission',
  'tag',
  'user',
  'workspace'
])

const httpPrefix = /^https?:\/\//i
const slugPattern = /^[A-Za-z0-9]{8}$/

type PatchLookupInput =
  | { kind: 'empty' }
  | { kind: 'invalid_url' | 'invalid_id'; reason: string }
  | { kind: 'url_slug'; exactUniqueId: string }
  | { kind: 'exact_id'; exactId: number }
  | {
      kind: 'number_or_keyword' | 'slug_or_keyword' | 'keyword'
      exactId: number | null
      exactUniqueId: string | null
      keyword: string
    }

const httpHost = (address: string | undefined) => {
  if (!address || !httpPrefix.test(address)) return null
  try {
    const url = new URL(address)
    return url.username || url.password ? null : url.host
  } catch {
    return null
  }
}

const isSiteUrl = (address: string) => {
  const host = httpHost(address)
  const sites = [
    kunMoyuMoe.domain.main,
    process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV,
    process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD
  ]
  return host !== null && sites.some((site) => httpHost(site) === host)
}

export const sanitizePatchLookupQueryForRequest = (raw: string): string => {
  const value = raw.trim()
  if (!httpPrefix.test(value) && !value.startsWith('/')) return value
  const link = value.split(/[?#]/, 1)[0]
  // Strip userinfo while keeping the address in the rejected // form.
  return link.replace(/^(?:https?:)?\/\/[^/]*@/i, '//')
}

const parseLink = (link: string): PatchLookupInput => {
  if (
    link.startsWith('//') ||
    link.includes('\\') ||
    (httpPrefix.test(link) && !isSiteUrl(link))
  ) {
    return { kind: 'invalid_url', reason: '仅支持本站游戏条目链接' }
  }

  // Inspect the original path before URL normalization can remove dot segments.
  const path = link.replace(/^https?:\/\/[^/]*/i, '')
  const segment = /^\/([^/]+)\/?$/.exec(path)?.[1]
  if (!segment || reservedRoutes.has(segment.toLowerCase())) {
    return { kind: 'invalid_url', reason: '该链接不是游戏条目详情页地址' }
  }
  if (!slugPattern.test(segment)) {
    return { kind: 'invalid_url', reason: '未识别到有效的 8 位条目短码' }
  }
  return { kind: 'url_slug', exactUniqueId: segment }
}

export const parsePatchLookupInput = (raw: string): PatchLookupInput => {
  const value = sanitizePatchLookupQueryForRequest(raw)
  if (!value) return { kind: 'empty' }
  if (httpPrefix.test(value) || value.startsWith('/')) return parseLink(value)

  const idMatch = /^#(\d{1,10})$/.exec(value)
  if (idMatch) {
    const id = Number(idMatch[1])
    if (id < 1 || id > MAX_PUBLIC_PATCH_ID) {
      return { kind: 'invalid_id', reason: '条目 ID 超出有效范围' }
    }
    return { kind: 'exact_id', exactId: id }
  }

  const isSlug =
    slugPattern.test(value) && !reservedRoutes.has(value.toLowerCase())
  const exactUniqueId = isSlug ? value : null
  if (/^\d+$/.test(value)) {
    const id = Number(value)
    return {
      kind: 'number_or_keyword',
      exactId: !value.startsWith('0') && id <= MAX_PUBLIC_PATCH_ID ? id : null,
      exactUniqueId,
      keyword: value
    }
  }
  return {
    kind: isSlug ? 'slug_or_keyword' : 'keyword',
    exactId: null,
    exactUniqueId,
    keyword: value
  }
}
