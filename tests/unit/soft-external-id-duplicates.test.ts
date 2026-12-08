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
  it('keeps VNDB acknowledgement when adding an unmatched Bangumi ID and names only new duplicate fields', async () => {
    const row = { id: 1, unique_id: 'A', name: 'Shared' }
    db.patch.findMany.mockImplementation(async ({ where }) =>
      where.vndb_id ? [row] : []
    )
    const input = {
      vndbId: 'v1',
      bangumiId: '2',
      isDuplicate: true,
      duplicateConfirmedKey: buildSoftExternalIdSignature({ vndbId: 'v1' })
    }
    expect(await validateSoftExternalIdConfirmation(input)).toBeNull()
    db.patch.findMany.mockResolvedValue([row])
    expect(await validateSoftExternalIdConfirmation(input)).toBe(
      '检测到 Bangumi ID 与已收录条目重复，请核对重复条目并勾选确认后再提交'
    )
  })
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
      matchedFields: ['vndbId', 'bangumiId', 'steamId'],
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
  it('validates matching fields beyond the displayed duplicate limit', async () => {
    db.patch.findMany.mockImplementation(async ({ where }) =>
      where.vndb_id
        ? Array.from({ length: 21 }, (_, id) => ({
            id: id + 1,
            unique_id: `V${id}`,
            name: 'VN'
          }))
        : [{ id: 99, unique_id: 'B', name: 'Bangumi' }]
    )
    const input = {
      vndbId: 'v1',
      bangumiId: '2',
      isDuplicate: true,
      duplicateConfirmedKey: '["v1","",""]'
    }
    const matches = await findSoftExternalIdDuplicates(input)
    expect(matches.duplicates.some((item) => item.uniqueId === 'B')).toBe(false)
    expect(matches.matchedFields).toEqual(['vndbId', 'bangumiId'])
    expect(await validateSoftExternalIdConfirmation(input)).toContain(
      '检测到 Bangumi ID'
    )
  })
  it('preserves unchanged initial fields for administrator edits and names all changed duplicate fields', async () => {
    db.patch.findMany.mockResolvedValue([
      { id: 1, unique_id: 'A', name: 'Shared' }
    ])
    expect(
      await validateSoftExternalIdConfirmation(
        { vndbId: 'v1', bangumiId: '2' },
        { initialConfirmedKey: '["v1","",""]' }
      )
    ).toContain('检测到 Bangumi ID')
    expect(
      await validateSoftExternalIdConfirmation({
        vndbId: 'v2',
        bangumiId: '2',
        steamId: '3',
        isDuplicate: true,
        duplicateConfirmedKey: '["v1","2",""]'
      })
    ).toContain('检测到 VNDB ID、Steam ID')
    expect(
      await validateSoftExternalIdConfirmation(
        { vndbId: 'v1', isDuplicate: true },
        { allowLegacyVndb: true }
      )
    ).toBeNull()
  })
})
