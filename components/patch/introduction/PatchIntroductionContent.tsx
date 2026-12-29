'use client'

import { useEffect, useMemo, useRef } from 'react'
import DOMPurify from 'isomorphic-dompurify'
import dynamic from 'next/dynamic'
import { useMounted } from '~/hooks/useMounted'
import { KunLink } from '~/components/kun/milkdown/plugins/components/link/KunLink'
import { KunExternalLink } from '~/components/kun/external-link/ExternalLink'
import {
  SAFE_MEDIA_PROTOCOLS,
  isSameOriginHref,
  sanitizeUserHref,
  sanitizeUserUrl
} from '~/utils/safeUrl'
import {
  mountReplacement,
  unmountReplacements,
  type ReactReplacement
} from '~/utils/reactReplacement'

import './_adjust.scss'

const KunPlyr = dynamic(
  () =>
    import('~/components/kun/milkdown/plugins/components/video/Plyr').then(
      (mod) => mod.KunPlyr
    ),
  { ssr: false }
)

interface Props {
  /** Server-rendered introduction HTML (markdownToHtmlExtend output). */
  html: string
}

/**
 * Renders a patch introduction's HTML and hydrates its embedded links and video
 * players. Shared by the live detail page and the submission preview so the two
 * cannot drift: the same sanitize step, prose styling, and hydration run in
 * both. DOMPurify is applied immediately before injection.
 */
export const PatchIntroductionContent = ({ html }: Props) => {
  const contentRef = useRef<HTMLDivElement>(null)
  const isMounted = useMounted()
  // React rewrites innerHTML whenever this object changes, which would undo the
  // hydrated links, cards and players below; keep it stable per content.
  const content = useMemo(() => ({ __html: DOMPurify.sanitize(html) }), [html])

  useEffect(() => {
    if (!contentRef.current || !isMounted) {
      return
    }
    const replacements: ReactReplacement[] = []

    const externalLinkElements = contentRef.current.querySelectorAll(
      '[data-kun-external-link]'
    )
    externalLinkElements.forEach((element) => {
      const text = element.getAttribute('data-text')
      const href = element.getAttribute('data-href')
      const safeHref = href ? sanitizeUserHref(href) : null
      // Site links stay plain anchors and open in place.
      if (
        !text ||
        !safeHref ||
        isSameOriginHref(safeHref, window.location.origin)
      ) {
        return
      }
      // An inline wrapper keeps the link inside its paragraph.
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

    const videoElements = contentRef.current.querySelectorAll(
      '[data-video-player]'
    )
    videoElements.forEach((element) => {
      const src = element.getAttribute('data-src')
      const safeSrc = src ? sanitizeUserUrl(src, SAFE_MEDIA_PROTOCOLS) : null
      if (!safeSrc) {
        return
      }
      const container = document.createElement('div')
      container.className = element.className
      replacements.push(
        mountReplacement(element, container, <KunPlyr src={safeSrc} />)
      )
    })

    const linkElements = contentRef.current.querySelectorAll('[data-kun-link]')
    linkElements.forEach((element) => {
      const href = element.getAttribute('data-href')
      const text = element.getAttribute('data-text')
      const safeHref = href ? sanitizeUserHref(href) : null
      if (!safeHref || !text) return

      const container = document.createElement('div')
      container.className = element.className
      replacements.push(
        mountReplacement(
          element,
          container,
          <KunLink href={safeHref} text={text} />
        )
      )
    })

    return () => unmountReplacements(replacements)
  }, [content, isMounted])

  return (
    <div
      ref={contentRef}
      dangerouslySetInnerHTML={content}
      className="kun-prose max-w-none"
    />
  )
}
