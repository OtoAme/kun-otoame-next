import { formatChinaDate } from '~/utils/fixedTimezoneDate'

export interface ResourceDateItem {
  label: '创建于' | '更新于'
  /** `YYYY-MM-DD` in UTC+08:00. */
  date: string
  /** ISO instant for the `<time>` element. */
  dateTime: string
}

/**
 * Dates shown under a resource title. 更新于 is the last write to the resource
 * row (edit, approval, handover, move, hide or restore, merge; downloads and
 * likes do not touch it) and is left out when it falls on the creation day.
 */
export const resourceDateItems = (
  created: string,
  updated?: string
): ResourceDateItem[] => {
  const createdDate = formatChinaDate(created)
  if (!createdDate) return []
  const items: ResourceDateItem[] = [
    {
      label: '创建于',
      date: createdDate,
      dateTime: new Date(created).toISOString()
    }
  ]
  const updatedDate = updated ? formatChinaDate(updated) : null
  if (updated && updatedDate && updatedDate !== createdDate) {
    items.push({
      label: '更新于',
      date: updatedDate,
      dateTime: new Date(updated).toISOString()
    })
  }
  return items
}
