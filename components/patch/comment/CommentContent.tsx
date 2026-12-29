'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@heroui/button'
import { ChevronDown, ChevronUp } from 'lucide-react'
import DOMPurify from 'isomorphic-dompurify'
import { useMounted } from '~/hooks/useMounted'
import { KunExternalLink } from '~/components/kun/external-link/ExternalLink'
import { isSameOriginHref, sanitizeUserHref } from '~/utils/safeUrl'
import {
  mountReplacement,
  unmountReplacements,
  type ReactReplacement
} from '~/utils/reactReplacement'
import type { PatchComment } from '~/types/api/patch'

interface Props {
  comment: PatchComment
}

const COMMENT_IMAGE_MAX_HEIGHT_REM = 24
const DEFAULT_LINE_HEIGHT_PX = 28
const DEFAULT_COLLAPSED_MAX_HEIGHT =
  COMMENT_IMAGE_MAX_HEIGHT_REM * 16 + DEFAULT_LINE_HEIGHT_PX

export const CommentContent = ({ comment }: Props) => {
  const contentRef = useRef<HTMLDivElement>(null)
  const previousContentRef = useRef(comment.content)
  const isMounted = useMounted()
  const [collapsedMaxHeight, setCollapsedMaxHeight] = useState(
    DEFAULT_COLLAPSED_MAX_HEIGHT
  )
  const [isExpanded, setIsExpanded] = useState(false)
  const [isOverflowing, setIsOverflowing] = useState(false)
  // React rewrites innerHTML whenever this object changes, which would undo the
  // hydrated links below; keep it stable per content.
  const content = useMemo(
    () => ({ __html: DOMPurify.sanitize(comment.content) }),
    [comment.content]
  )

  useEffect(() => {
    if (previousContentRef.current === comment.content) {
      return
    }

    previousContentRef.current = comment.content
    setIsExpanded(false)
  }, [comment.content])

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

    return () => unmountReplacements(replacements)
  }, [content, isMounted])

  useLayoutEffect(() => {
    if (!contentRef.current || !isMounted) {
      return
    }

    const element = contentRef.current
    const rootFontSize =
      Number.parseFloat(
        window.getComputedStyle(document.documentElement).fontSize
      ) || 16
    const lineHeight =
      Number.parseFloat(window.getComputedStyle(element).lineHeight) ||
      DEFAULT_LINE_HEIGHT_PX
    const nextCollapsedMaxHeight =
      COMMENT_IMAGE_MAX_HEIGHT_REM * rootFontSize + lineHeight

    setCollapsedMaxHeight(nextCollapsedMaxHeight)

    const updateOverflowState = () => {
      setIsOverflowing(element.scrollHeight > nextCollapsedMaxHeight + 8)
    }

    const frameId = window.requestAnimationFrame(updateOverflowState)
    const images = Array.from(element.querySelectorAll('img'))
    images.forEach((img) => {
      img.addEventListener('load', updateOverflowState)
    })

    const mutationObserver = new MutationObserver(updateOverflowState)
    mutationObserver.observe(element, { childList: true, subtree: true })

    return () => {
      window.cancelAnimationFrame(frameId)
      images.forEach((img) => {
        img.removeEventListener('load', updateOverflowState)
      })
      mutationObserver.disconnect()
    }
  }, [content, isMounted])

  useEffect(() => {
    if (!isOverflowing) {
      setIsExpanded(false)
    }
  }, [isOverflowing])

  return (
    <div
      ref={contentRef}
      dangerouslySetInnerHTML={content}
      className="kun-prose kun-comment-content max-w-none"
    />
  )
}
