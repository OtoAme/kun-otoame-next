import { describe, expect, it } from 'vitest'
import { resourceDateItems } from '~/components/patch/resource/resourceDates'

const created = 'Fri Sep 11 2026 13:01:26 GMT+0800 (China Standard Time)'

describe('resourceDateItems', () => {
  it('shows both dates when the resource was updated on a later day', () => {
    expect(resourceDateItems(created, '2026-10-16T03:57:34.195Z')).toEqual([
      {
        label: '创建于',
        date: '2026-09-11',
        dateTime: '2026-09-11T05:01:26.000Z'
      },
      {
        label: '更新于',
        date: '2026-10-16',
        dateTime: '2026-10-16T03:57:34.195Z'
      }
    ])
  })

  it('shows only the creation date when both fall on the same UTC+8 day', () => {
    // Created and updated differ by milliseconds when a resource is created.
    expect(
      resourceDateItems(created, '2026-09-11T05:01:26.120Z').map(
        (item) => item.label
      )
    ).toEqual(['创建于'])
    // 23:59 and 00:10 the next morning are different days in UTC+8.
    expect(
      resourceDateItems('2026-09-11T15:59:00Z', '2026-09-11T16:10:00Z').map(
        (item) => item.date
      )
    ).toEqual(['2026-09-11', '2026-09-12'])
  })

  it('drops a missing or unparsable date instead of inventing one', () => {
    expect(resourceDateItems(created).map((item) => item.label)).toEqual([
      '创建于'
    ])
    expect(resourceDateItems(created, 'bad')).toHaveLength(1)
    expect(resourceDateItems('bad', '2026-10-16T03:57:34.195Z')).toEqual([])
  })
})
