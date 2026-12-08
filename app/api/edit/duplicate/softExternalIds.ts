import type { Prisma } from '@prisma/client'
import { prisma } from '~/prisma/index'
import {
  hasValidSoftExternalIdConfirmation,
  normalizeSoftExternalIds,
  parseNumericExternalId,
  SOFT_EXTERNAL_ID_FIELDS,
  type ExternalIdDuplicate,
  type SoftExternalIdConfirmation,
  type SoftExternalIds
} from '~/utils/softExternalIds'

type Client = Pick<Prisma.TransactionClient, 'patch'>

export const findSoftExternalIdDuplicates = async (
  input: SoftExternalIds & { excludePatchId?: number },
  client: Client = prisma,
  limit = 20
) => {
  const ids = normalizeSoftExternalIds(input)
  const columns = {
    vndbId: ids.vndbId || null,
    bangumiId: parseNumericExternalId(ids.bangumiId),
    steamId: parseNumericExternalId(ids.steamId)
  }
  const names = {
    vndbId: 'vndb_id',
    bangumiId: 'bangumi_id',
    steamId: 'steam_id'
  } as const
  const all = new Map<string, ExternalIdDuplicate & { id: number }>()
  for (const field of SOFT_EXTERNAL_ID_FIELDS) {
    if (columns[field] === null) continue
    const rows = await client.patch.findMany({
      where: {
        [names[field]]: columns[field],
        ...(input.excludePatchId ? { id: { not: input.excludePatchId } } : {})
      },
      orderBy: { id: 'asc' },
      select: { id: true, unique_id: true, name: true }
    })
    for (const row of rows) {
      const item = all.get(row.unique_id) ?? {
        id: row.id,
        uniqueId: row.unique_id,
        name: row.name,
        matchedFields: []
      }
      item.matchedFields.push(field)
      all.set(row.unique_id, item)
    }
  }
  const matches = [...all.values()].sort((a, b) => a.id - b.id)
  return {
    duplicates: matches.slice(0, limit).map(({ id: _id, ...item }) => item),
    total: matches.length,
    truncated: matches.length > limit
  }
}

export const validateSoftExternalIdConfirmation = async (
  input: SoftExternalIdConfirmation & { excludePatchId?: number },
  options: { allowLegacyVndb?: boolean; client?: Client } = {}
) => {
  const result = await findSoftExternalIdDuplicates(input, options.client)
  if (
    !result.total ||
    hasValidSoftExternalIdConfirmation(input, options.allowLegacyVndb)
  )
    return null
  return '外部 ID 与已收录条目重复，请核对重复条目并勾选确认后再提交'
}
