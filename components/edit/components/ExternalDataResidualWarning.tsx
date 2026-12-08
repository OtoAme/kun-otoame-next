'use client'

import type { ReactNode } from 'react'
import {
  normalizeSoftExternalIds,
  type FetchedExternalIds,
  type SoftExternalIds
} from '~/utils/softExternalIds'

export const ExternalDataResidualWarning = ({
  data,
  fetched,
  children,
  forceShow = false
}: {
  data: SoftExternalIds & { vndbRelationId?: string }
  fetched: FetchedExternalIds
  children: ReactNode
  forceShow?: boolean
}) => {
  const current = {
    ...normalizeSoftExternalIds(data),
    vndbRelationId: (data.vndbRelationId ?? '').trim().toLowerCase()
  }
  const changed = Object.entries(fetched).some(
    ([field, value]) =>
      value &&
      current[field as keyof typeof current] !==
        (field === 'vndbRelationId'
          ? value.trim().toLowerCase()
          : normalizeSoftExternalIds({ [field]: value })[
              field as 'vndbId' | 'bangumiId' | 'steamId'
            ])
  )
  if (!changed && !forceShow) return null
  return (
    <section
      role="status"
      aria-label="外部资料残留提醒"
      className="space-y-3 rounded-lg border border-warning-300 bg-warning-50 p-3 dark:bg-warning-100/10"
    >
      <h3 className="font-medium">外部编号已修改，旧资料仍然保留</h3>
      <p className="text-sm">
        此前获取的别名、标签、发售日和会社信息等仍留在当前编辑中，建议清除信息或新建草稿后重新获取；编辑正式条目时可恢复初始载入的线上内容。
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  )
}
