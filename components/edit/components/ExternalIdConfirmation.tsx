'use client'

import { Checkbox, Chip } from '@heroui/react'
import type { ExternalIdDuplicateResponse } from '~/utils/softExternalIds'

const labels: Record<string, string> = {
  vndbId: 'VNDB ID',
  bangumiId: 'Bangumi ID',
  steamId: 'Steam ID'
}

export const ExternalIdConfirmation = ({
  result,
  confirmed,
  onChange,
  disabled,
  error
}: {
  result: ExternalIdDuplicateResponse
  confirmed: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  error?: string
}) => {
  const items = (result.duplicates ?? []).filter((item) =>
    item.matchedFields?.some((field) => labels[field])
  )
  if (error)
    return (
      <p role="alert" className="text-sm text-danger">
        查重失败：{error}
      </p>
    )
  if (!items.length) return null
  return (
    <section
      aria-label="外部 ID 重复确认"
      className="space-y-3 rounded-lg border border-warning-300 bg-warning-50 p-3 dark:bg-warning-100/10"
    >
      <h3 className="font-medium">外部 ID 重复提醒</h3>
      <p className="text-sm">
        以下已收录条目使用了相同的外部编号，请先核对版本。
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.uniqueId} className="flex flex-wrap items-center gap-2">
            <a
              className="min-w-0 break-words text-sm text-primary underline"
              href={`/${item.uniqueId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {item.name}（{item.uniqueId}）
            </a>
            {item.matchedFields
              .filter((field) => labels[field])
              .map((field) => (
                <Chip key={field} size="sm" variant="flat" color="warning">
                  {labels[field]}
                </Chip>
              ))}
          </li>
        ))}
      </ul>
      {result.softDuplicatesTruncated && (
        <p className="text-sm">
          共 {result.softDuplicateTotal} 条匹配，显示前 {items.length} 条。
        </p>
      )}
      <Checkbox
        isSelected={confirmed}
        isDisabled={disabled}
        onValueChange={onChange}
        size="sm"
      >
        已核对上述条目，确认本次发布为不同版本、FD
        或合集；确认后获取外部资料并提交
      </Checkbox>
    </section>
  )
}
