'use client'

import { Chip, Tooltip } from '@heroui/react'
import { KunPatchAttribute } from '~/components/kun/PatchAttribute'
import { ResourceCaseBadge } from '~/components/case/ResourceCaseBadge'
import { useTapTooltip } from '~/hooks/useTapTooltip'
import type { PatchResource } from '~/types/api/patch'
import { readPublicMirrorFacts } from './publicMirrorFacts'

const StaffBackupChip = ({ backedUpAt }: { backedUpAt?: string }) => {
  const { tooltipProps, triggerProps } = useTapTooltip()
  const description = backedUpAt ? `备份于 ${backedUpAt}` : '备份时间未记录'
  return (
    <Tooltip content={description} {...tooltipProps}>
      <Chip
        as="button"
        type="button"
        size="sm"
        color="success"
        variant="flat"
        className="cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        {...triggerProps}
      >
        站方备份<span className="sr-only">，{description}</span>
      </Chip>
    </Tooltip>
  )
}

/**
 * Status chips of a resource, in reading order: 站方维护, 站方备份 and, when
 * `showCases` is set, the public issue badges. Renders nothing without any.
 */
export const ResourceStatusChips = ({
  resource,
  showCases = false
}: {
  resource: PatchResource
  showCases?: boolean
}) => {
  const facts = readPublicMirrorFacts(resource)
  const showStaffBackup = facts.hasStaffBackup && resource.user.role <= 2
  const cases = showCases ? (resource.caseSummaries ?? []) : []
  if (!facts.staffMaintained && !showStaffBackup && !cases.length) return null
  return (
    <div className="flex flex-wrap gap-2">
      {facts.staffMaintained ? (
        <Chip size="sm" variant="flat">
          站方维护
        </Chip>
      ) : null}
      {showStaffBackup ? (
        <StaffBackupChip backedUpAt={facts.backupDates[0]} />
      ) : null}
      {cases.map((summary) => (
        <ResourceCaseBadge key={summary.group} summary={summary} />
      ))}
    </div>
  )
}

interface Props {
  resource: PatchResource
  /** Set when the caller renders `ResourceStatusChips` elsewhere. */
  hideStatus?: boolean
}

export const ResourceInfo = ({ resource, hideStatus = false }: Props) => (
  <div className="min-w-0 space-y-2">
    <KunPatchAttribute
      types={resource.type}
      languages={resource.language}
      platforms={resource.platform}
      chipContentClassName="font-medium"
    />
    {hideStatus ? null : <ResourceStatusChips resource={resource} />}
  </div>
)
