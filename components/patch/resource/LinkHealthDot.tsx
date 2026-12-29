'use client'

import { Button, Popover, PopoverContent, PopoverTrigger } from '@heroui/react'
import { LINK_HEALTH_LABELS } from './linkHealthDisplay'
import { LinkHealthStatus } from './LinkHealthStatus'
import type { PatchResourceHealthLink } from '~/types/api/patch'

const isHollowOk = (link: PatchResourceHealthLink) =>
  link.health === 'ok' &&
  (!link.latestCheck || link.latestCheck.failed || !link.latestCheck.checkedAt)

interface Props {
  link: PatchResourceHealthLink
}

// Chip tint per health, matching the dot colours in styles/index.css.
const HEALTH_CHIP_CLASS: Record<PatchResourceHealthLink['health'], string> = {
  ok: 'bg-success/15 text-success-700 dark:text-success',
  suspect: 'bg-warning/20 text-warning-700 dark:text-warning',
  disputed: 'bg-secondary/20 text-secondary-700 dark:text-secondary',
  broken: 'bg-danger/15 text-danger-600 dark:text-danger'
}

/** Health status chip of one link; pressing it opens the detection details. */
export const LinkHealthDot = ({ link }: Props) => {
  const label = LINK_HEALTH_LABELS[link.health]

  return (
    <Popover
      placement="bottom-start"
      classNames={{
        content: 'max-w-[min(20rem,calc(100vw-1.5rem))] items-start text-left'
      }}
    >
      <PopoverTrigger>
        <Button
          size="sm"
          radius="full"
          disableRipple
          aria-label={`${label}，查看检测详情`}
          className={`h-6 min-w-0 gap-1.5 px-2 text-tiny ${HEALTH_CHIP_CLASS[link.health]}`}
        >
          <span
            className="kun-link-health-dot !size-1.5"
            data-health={link.health}
            {...(isHollowOk(link) ? { 'data-hollow': 'true' } : {})}
          />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <LinkHealthStatus link={link} />
      </PopoverContent>
    </Popover>
  )
}
