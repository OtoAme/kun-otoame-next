'use client'

import { Checkbox, Chip } from '@heroui/react'
import {
  getMatchedSoftFields,
  SOFT_EXTERNAL_ID_LABELS,
  type BlockedExternalFetch,
  type ExternalIdDuplicateResponse,
  type SoftExternalIdField
} from '~/utils/softExternalIds'

const labels: Record<string, string> = SOFT_EXTERNAL_ID_LABELS

export const ExternalIdConfirmation = ({
  result,
  confirmed,
  onChange,
  disabled,
  error,
  unconfirmedFields = [],
  blockedFetches = []
}: {
  result: ExternalIdDuplicateResponse
  confirmed: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  error?: string
  unconfirmedFields?: SoftExternalIdField[]
  blockedFetches?: BlockedExternalFetch[]
}) => {
  const items = (result.duplicates ?? []).filter((item) =>
    item.matchedFields?.some((field) => labels[field])
  )
  const duplicateError = error ? (
    <p role="alert" className="text-sm text-danger">
      查重失败：{error}
    </p>
  ) : null
  if (!items.length && !blockedFetches.length) return duplicateError
  const matched = getMatchedSoftFields(result)
    .map((field) => labels[field])
    .join('、')
  const unconfirmed = unconfirmedFields.map((field) => labels[field]).join('、')
  const actions = [
    ...new Set(blockedFetches.map((item) => `「${item.actionLabel}」`))
  ].join('、')
  return (
    <section
      aria-label="外部 ID 重复确认"
      className="space-y-3 rounded-lg border border-warning-300 bg-warning-50 p-3 dark:bg-warning-100/10"
    >
      <h3 className="font-medium">外部 ID 重复提醒</h3>
      {duplicateError}
      {items.length > 0 && (
        <p className="text-sm">
          以下已收录条目使用了相同的 {matched}
          {unconfirmed && `（其中 ${unconfirmed} 尚未确认）`}
          ，请先核对版本：
        </p>
      )}
      <p className="text-sm">
        <strong className="font-semibold text-warning-800 dark:text-warning-300">
          勾选确认后，需重新获取外部资料。
        </strong>
      </p>
      {blockedFetches.length > 0 && (
        <p
          role="alert"
          className="break-words rounded-md border border-danger-300 bg-danger-50 px-3 py-2 text-sm font-bold text-danger-700 dark:border-danger-500/40 dark:bg-danger-500/15 dark:text-danger-300"
        >
          {confirmed
            ? `已勾选确认，请重新点击下方的${actions}获取资料。`
            : `本次${actions}未执行，请先勾选下方确认，再重新点击${actions}获取资料。`}
        </p>
      )}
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
      {items.length > 0 && (
        <Checkbox
          isSelected={confirmed}
          isDisabled={disabled}
          onValueChange={onChange}
          size="sm"
        >
          已核对上述条目，确认本次发布为不同版本、FD
          或合集；确认后获取外部资料并提交
        </Checkbox>
      )}
    </section>
  )
}
