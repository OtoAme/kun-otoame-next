import { parseResourceLink } from '~/utils/resourceLink'

export const CLOUDREVE_PAN_DOMAIN = 'pan.otoame.top'

export const CLOUDREVE_SIZE_MESSAGES = {
  loading: '正在尝试从 OtoAme 官方盘获取文件大小',
  success: '获取文件大小成功',
  error: '获取文件大小失败，请手动填写资源大小'
} as const

const extractKeyFromParsedUrl = (url: URL): string => {
  if (url.hostname !== CLOUDREVE_PAN_DOMAIN) {
    return ''
  }

  const paths = (url.hash.startsWith('#/') ? url.hash.slice(1) : url.pathname)
    .split('/')
    .filter(Boolean)
  return paths.at(-1) ?? ''
}

export const extractCloudreveShareKey = (link: string): string => {
  const trimmed = link.trim()
  if (!trimmed) {
    return ''
  }

  try {
    return extractKeyFromParsedUrl(new URL(trimmed))
  } catch {
    const parsedUrl = parseResourceLink(trimmed).url
    if (!parsedUrl || parsedUrl === trimmed) {
      return ''
    }
    try {
      return extractKeyFromParsedUrl(new URL(parsedUrl))
    } catch {
      return ''
    }
  }
}

export const formatSize = (sizeInBytes: number): string => {
  if (sizeInBytes >= 1024 ** 3) {
    return `${Number((sizeInBytes / 1024 ** 3).toPrecision(4))} GB`
  }
  return `${(sizeInBytes / 1024 ** 2).toFixed(3)} MB`
}

export interface AutoFetchCloudreveSizeCheck {
  disabled?: boolean
  storage: string
  content: string
  size: string
}

/**
 * Returns the trimmed link content when an OtoAme resource-disk link is
 * eligible for blur-triggered automatic size lookup; otherwise null.
 */
export const shouldAutoFetchCloudreveSize = (
  input: AutoFetchCloudreveSizeCheck
): string | null => {
  if (input.disabled) {
    return null
  }
  if (input.storage !== 'touchgal') {
    return null
  }
  if (input.size.trim() !== '') {
    return null
  }
  const content = input.content.trim()
  if (!content || !content.includes(CLOUDREVE_PAN_DOMAIN)) {
    return null
  }
  return content
}

export const fetchCloudreveShareSize = async (
  link: string,
  options?: { signal?: AbortSignal }
): Promise<number | null> => {
  if (options?.signal?.aborted) {
    return null
  }
  const key = extractCloudreveShareKey(link)
  if (!key) {
    return null
  }

  try {
    const response = await fetch(
      `/api/cloudreve/share-size?key=${encodeURIComponent(key)}`,
      options?.signal ? { signal: options.signal } : undefined
    )
    if (options?.signal?.aborted || !response.ok) {
      return null
    }

    const data: { size?: number } = await response.json()
    if (options?.signal?.aborted) {
      return null
    }
    return typeof data.size === 'number' && data.size > 0 ? data.size : null
  } catch {
    return null
  }
}
