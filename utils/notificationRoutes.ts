/** Keep the review source and selected record together, including on mobile. */
export const notificationReviewHref = (
  kind: 'submission' | 'resource-apply',
  id?: number
) =>
  `/dashboard/inbox?kinds=${kind}${id === undefined ? '' : `&kind=${kind}&id=${id}`}`

const adminPages: Record<string, string> = {
  '/admin': '/dashboard',
  '/admin/creator': '/dashboard/creator',
  '/admin/otomegame': '/dashboard/game',
  '/admin/resource': '/dashboard/resource',
  '/admin/comment': '/dashboard/comment',
  '/admin/rating': '/dashboard/rating',
  '/admin/stickers': '/dashboard/sticker',
  '/admin/shoutbox': '/dashboard/shoutbox',
  '/admin/user': '/dashboard/user',
  '/admin/log': '/dashboard/log',
  '/admin/setting': '/dashboard/setting',
  '/admin/email': '/dashboard/email'
}

/** Resolve stored notification links without rewriting historical records. */
export const notificationDestination = (
  href: string,
  origin?: string
): string => {
  if (origin && /^https?:\/\//i.test(href)) {
    try {
      const absolute = new URL(href)
      if (absolute.origin !== origin) return href
      const local = absolute.pathname + absolute.search + absolute.hash
      return /^\/admin(?:[/?#]|$)/.test(local)
        ? notificationDestination(local)
        : href
    } catch {
      return href
    }
  }
  if (!/^\/admin(?:[/?#]|$)/.test(href)) return href
  const url = new URL(href, 'https://notification.invalid')
  const path = url.pathname.replace(/\/$/, '')
  const submission = /^\/admin\/submission\/([1-9]\d*)$/.exec(path)
  if (submission) {
    return notificationReviewHref('submission', Number(submission[1]))
  }
  if (path === '/admin/submission') {
    const target = new URL(notificationReviewHref('submission'), url.origin)
    for (const [legacy, current] of [
      ['status', 'submissionStatus'],
      ['page', 'submissionPage'],
      ['query', 'search']
    ]) {
      const value = url.searchParams.get(legacy)
      if (value) target.searchParams.set(current, value)
    }
    return target.pathname + target.search
  }
  if (path === '/admin/resource-apply') {
    return notificationReviewHref('resource-apply')
  }
  const ledger = /^\/admin\/user\/([1-9]\d*)\/moemoepoint$/.exec(path)
  if (ledger)
    return `/dashboard/user/${ledger[1]}/moemoepoint${url.search}${url.hash}`
  const resource = /^\/admin\/resource\/link\/([1-9]\d*)$/.exec(path)
  if (resource)
    return `/dashboard/resource?searchField=id&search=${resource[1]}&id=${resource[1]}`
  const destination = adminPages[path]
  // Retired pages without a console equivalent land on the console overview.
  return destination ? destination + url.search + url.hash : '/dashboard'
}
