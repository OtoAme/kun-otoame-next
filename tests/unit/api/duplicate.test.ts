import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMocks = vi.hoisted(() => ({
  patch: {
    findFirst: vi.fn(),
    findMany: vi.fn()
  }
}))

vi.mock('~/prisma/index', () => ({
  prisma: prismaMocks
}))

import { duplicate } from '~/app/api/edit/duplicate/service'

describe('edit duplicate service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMocks.patch.findFirst.mockResolvedValue(null)
    prismaMocks.patch.findMany.mockResolvedValue([])
  })

  it('excludes the current patch when checking rewrite duplicates', async () => {
    prismaMocks.patch.findMany.mockResolvedValue([])

    const result = await duplicate({
      vndbId: 'v123',
      excludeId: '10'
    })

    expect(result).toEqual({})
    expect(prismaMocks.patch.findMany).toHaveBeenCalledWith({
      where: { vndb_id: 'v123', id: { not: 10 } },
      select: { id: true, unique_id: true, name: true },
      orderBy: { id: 'asc' }
    })
  })

  it('checks Steam ID duplicates', async () => {
    prismaMocks.patch.findMany.mockResolvedValue([
      {
        id: 1,
        unique_id: 'steam123',
        name: 'Steam Duplicate'
      }
    ])

    const result = await duplicate({
      steamId: '3655150'
    })

    expect(result).toEqual({
      uniqueId: 'steam123',
      matchedFields: ['steamId'],
      duplicates: [
        {
          uniqueId: 'steam123',
          name: 'Steam Duplicate',
          matchedFields: ['steamId']
        }
      ],
      softDuplicateTotal: 1,
      softDuplicatesTruncated: false
    })
    expect(prismaMocks.patch.findMany).toHaveBeenCalledWith({
      where: { steam_id: 3655150 },
      select: { id: true, unique_id: true, name: true },
      orderBy: { id: 'asc' }
    })
  })

  it('checks Bangumi ID duplicates', async () => {
    prismaMocks.patch.findMany.mockResolvedValue([
      {
        id: 1,
        unique_id: 'bangumi1',
        name: 'Bangumi Duplicate'
      }
    ])

    const result = await duplicate({
      bangumiId: '172612'
    })

    expect(result).toEqual({
      uniqueId: 'bangumi1',
      matchedFields: ['bangumiId'],
      duplicates: [
        {
          uniqueId: 'bangumi1',
          name: 'Bangumi Duplicate',
          matchedFields: ['bangumiId']
        }
      ],
      softDuplicateTotal: 1,
      softDuplicatesTruncated: false
    })
    expect(prismaMocks.patch.findMany).toHaveBeenCalledWith({
      where: { bangumi_id: 172612 },
      select: { id: true, unique_id: true, name: true },
      orderBy: { id: 'asc' }
    })
  })

  it('includes actual matched fields whose duplicate rows were truncated', async () => {
    prismaMocks.patch.findMany.mockImplementation(async ({ where }) =>
      where.vndb_id
        ? Array.from({ length: 20 }, (_, index) => ({
            id: index + 1,
            unique_id: `V${index}`,
            name: 'VN'
          }))
        : [{ id: 21, unique_id: 'B', name: 'Bangumi' }]
    )
    const result = await duplicate({ vndbId: 'v1', bangumiId: '2' })
    expect(result).toMatchObject({
      matchedFields: ['vndbId', 'bangumiId'],
      softDuplicateTotal: 21,
      softDuplicatesTruncated: true
    })
    expect(result.duplicates).toHaveLength(20)
  })
})
