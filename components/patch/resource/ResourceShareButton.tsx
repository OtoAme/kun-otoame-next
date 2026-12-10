'use client'

import { Button } from '@heroui/button'
import { Tooltip } from '@heroui/tooltip'
import { Share2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { resourceCardShareUrl } from '~/utils/patch/resourceHref'
import type { PatchResource } from '~/types/api/patch'

/** Share link of one resource card; the game page scrolls to and highlights it. */
export const resourceShareLink = (
  resource: Pick<PatchResource, 'id' | 'uniqueId'>
) => resourceCardShareUrl(resource.uniqueId, resource.id)

const fallbackCopyText = (text: string) => {
  if (typeof document === 'undefined') return false
  const currentActive = document.activeElement as HTMLElement | null
  const activeElement =
    typeof currentActive?.focus === 'function' ? currentActive : null
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
    activeElement?.focus({ preventScroll: true })
  }
}

const copyShareText = async (text: string) => {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return fallbackCopyText(text)
    }
  }
  return fallbackCopyText(text)
}

export const ResourceShareButton = ({
  resource
}: {
  resource: Pick<PatchResource, 'id' | 'uniqueId'>
}) => {
  const handleCopy = async () => {
    const copied = await copyShareText(resourceShareLink(resource))
    if (copied) {
      toast.success('资源分享链接已复制')
    } else {
      toast.error('复制失败，请更换浏览器后重试')
    }
  }
  return (
    <Tooltip content="复制分享链接">
      <Button
        size="sm"
        variant="light"
        isIconOnly
        aria-label="复制分享链接"
        onPress={() => void handleCopy()}
      >
        <Share2 className="size-4" />
      </Button>
    </Tooltip>
  )
}
