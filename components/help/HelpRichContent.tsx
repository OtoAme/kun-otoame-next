'use client'

import { useEffect, useMemo, useRef } from 'react'
import DOMPurify from 'isomorphic-dompurify'
import { useMounted } from '~/hooks/useMounted'
import { KunExternalLink } from '~/components/kun/external-link/ExternalLink'
import { isSameOriginHref, sanitizeUserHref } from '~/utils/safeUrl'
import { cn } from '~/utils/cn'
import {
  mountReplacement,
  unmountReplacements,
  type ReactReplacement
} from '~/utils/reactReplacement'

/** Server-rendered markdown HTML, with the comment area's link handling. */
/**
 * `answer` shows body images as small inline thumbnails so answers stay
 * compact; the lightbox opens the full image. Posts keep the larger preview.
 */
export const HelpRichContent = ({
  html,
  variant = 'post'
}: {
  html: string
  variant?: 'post' | 'answer'
}) => {
  const ref = useRef<HTMLDivElement>(null)
  const mounted = useMounted()
  // React rewrites innerHTML whenever this object changes, which would undo the
  // hydrated links below; keep it stable per content.
  const content = useMemo(() => ({ __html: DOMPurify.sanitize(html) }), [html])

  useEffect(() => {
    if (!ref.current || !mounted) return
    const replacements: ReactReplacement[] = []
    ref.current
      .querySelectorAll('[data-kun-external-link]')
      .forEach((element) => {
        const text = element.getAttribute('data-text')
        const href = element.getAttribute('data-href')
        const safeHref = href ? sanitizeUserHref(href) : null
        // Site links stay plain anchors and open in place.
        if (
          !text ||
          !safeHref ||
          isSameOriginHref(safeHref, window.location.origin)
        )
          return
        const container = document.createElement('span')
        container.className = element.className
        replacements.push(
          mountReplacement(
            element,
            container,
            <KunExternalLink link={safeHref} showAnchorIcon={false}>
              {text}
            </KunExternalLink>
          )
        )
      })
    return () => unmountReplacements(replacements)
  }, [content, mounted])

  return (
    <div
      ref={ref}
      dangerouslySetInnerHTML={content}
      className={cn(
        'kun-prose kun-comment-content max-w-none break-words',
        // The renderer already turns each line break into <br>; the shared
        // pre-line rule would draw every break around an image twice.
        '[&_p]:!whitespace-normal [&_img]:!my-2',
        variant === 'answer' &&
          '[&_img]:!mr-2 [&_img]:!inline-block [&_img]:!h-28 [&_img]:!max-h-28 [&_img]:!w-auto [&_img]:!max-w-48 [&_img]:!object-cover [&_img]:align-top'
      )}
    />
  )
}
