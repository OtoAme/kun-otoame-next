import { beforeEach, describe, expect, it, vi } from 'vitest'
const db = vi.hoisted(() => ({ patch: { findMany: vi.fn() } }))
vi.mock('~/prisma/index', () => ({ prisma: db }))
import {
  findSoftExternalIdDuplicates,
  validateSoftExternalIdConfirmation
} from '~/app/api/edit/duplicate/softExternalIds'
import { buildSoftExternalIdSignature } from '~/utils/softExternalIds'

beforeEach(() => {
  db.patch.findMany.mockReset()
})
describe('shared soft duplicate query', () => {
  it('merges all matches by patch identity, sorts stably and counts before truncation', async () => {
    const a = { id: 1, unique_id: 'A', name: 'One' }
    const b = { id: 2, unique_id: 'B', name: 'Two' }
    db.patch.findMany.mockImplementation(async ({ where }) =>
      where.vndb_id ? [b, a] : where.bangumi_id ? [a] : [b]
    )
    const result = await findSoftExternalIdDuplicates(
      { vndbId: ' V1 ', bangumiId: '002', steamId: '3', excludePatchId: 9 },
      db as never,
      1
    )
    expect(result).toEqual({
      total: 2,
      truncated: true,
      duplicates: [
        { uniqueId: 'A', name: 'One', matchedFields: ['vndbId', 'bangumiId'] }
      ]
    })
    expect(db.patch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { bangumi_id: 2, id: { not: 9 } },
        orderBy: { id: 'asc' }
      })
    )
  })
  it('requires a matching ID combination key for Bangumi and Steam', async () => {
    db.patch.findMany.mockResolvedValue([
      { id: 1, unique_id: 'A', name: 'Shared' }
    ])
    const input = { bangumiId: '2', steamId: '3', isDuplicate: true }
    expect(await validateSoftExternalIdConfirmation(input)).toContain(
      '勾选确认'
    )
    expect(
      await validateSoftExternalIdConfirmation({
        ...input,
        duplicateConfirmedKey: buildSoftExternalIdSignature(input)
      })
    ).toBeNull()
  })
})
