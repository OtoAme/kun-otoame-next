'use client'

import { Chip, Tooltip } from '@heroui/react'
import { RESOURCE_CASE_BADGE_GROUPS } from '~/constants/case'
import { useTapTooltip } from '~/hooks/useTapTooltip'
import type { PatchCaseSummary } from '~/types/api/case'

interface Props {
  summary: PatchCaseSummary
}

// Problems with the resource or its links read as danger; a request for an
// update is not a fault, so it stays a softer warning.
const GROUP_COLORS: Record<PatchCaseSummary['group'], 'danger' | 'warning'> = {
  resource_issue: 'danger',
  link_failure: 'danger',
  resource_request: 'warning'
}

/** Visible chip text and the full description read out and shown on demand. */
export const resourceCaseBadgeText = (summary: PatchCaseSummary) => {
  const label =
    RESOURCE_CASE_BADGE_GROUPS.find((group) => group.key === summary.group)
      ?.label ?? ''
  const counted = summary.reportCount > 0
  return {
    visible: counted ? `${label} ${summary.reportCount}` : label,
    description: counted ? `${label}，${summary.reportCount} 人反馈` : label
  }
}

/**
 * 资源卡片公开徽标：一类问题一枚，只显示分组名与去重后的反馈人数，
 * 完整说明放在读屏文字和说明浮层里（桌面悬停、触屏点按）；不带正文、身份或任何链接。
 */
export const ResourceCaseBadge = ({ summary }: Props) => {
  const { visible, description } = resourceCaseBadgeText(summary)
  const { tooltipProps, triggerProps } = useTapTooltip()
  return (
    <Tooltip content={description} {...tooltipProps}>
      <Chip
        as="button"
        type="button"
        size="sm"
        color={GROUP_COLORS[summary.group]}
        variant="flat"
        className="max-w-full cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        {...triggerProps}
      >
        <span aria-hidden="true">{visible}</span>
        <span className="sr-only">{description}</span>
      </Chip>
    </Tooltip>
  )
}
