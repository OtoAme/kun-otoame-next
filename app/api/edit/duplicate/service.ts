import { z } from 'zod'
import { prisma } from '~/prisma/index'
import { duplicateSchema } from '~/validations/edit'
import { findSoftExternalIdDuplicates } from './softExternalIds'

export const duplicate = async (input: z.infer<typeof duplicateSchema>) => {
  const vndbId = input.vndbId?.toLowerCase()
  const vndbRelationId = input.vndbRelationId?.toLowerCase()
  const bangumiId = input.bangumiId
  const steamId = input.steamId
  const dlsiteCode = input.dlsiteCode?.toUpperCase()
  const title = input.title
  const excludeId = input.excludeId ? Number(input.excludeId) : undefined
  const excludeCurrentPatch = excludeId ? { id: { not: excludeId } } : {}

  const matchedFields: string[] = []
  const duplicates: {
    uniqueId: string
    name: string
    matchedFields: string[]
  }[] = []
  const seenIds = new Set<string>()

  const addResult = (uniqueId: string, name: string, fields: string[]) => {
    if (!seenIds.has(uniqueId)) {
      seenIds.add(uniqueId)
      duplicates.push({ uniqueId, name, matchedFields: fields })
    } else {
      const item = duplicates.find((item) => item.uniqueId === uniqueId)!
      item.matchedFields = [...new Set([...item.matchedFields, ...fields])]
    }
  }

  // vndbRelationId: strict, cannot repeat
  if (vndbRelationId) {
    const patch = await prisma.patch.findFirst({
      where: { vndb_relation_id: vndbRelationId, ...excludeCurrentPatch },
      select: { unique_id: true, name: true }
    })
    if (patch) {
      matchedFields.push('vndbRelationId')
      addResult(patch.unique_id, patch.name, ['vndbRelationId'])
    }
  }

  // dlsiteCode: strict, cannot repeat
  if (dlsiteCode) {
    const patch = await prisma.patch.findFirst({
      where: { dlsite_code: dlsiteCode, ...excludeCurrentPatch },
      select: { unique_id: true, name: true }
    })
    if (patch) {
      matchedFields.push('dlsiteCode')
      addResult(patch.unique_id, patch.name, ['dlsiteCode'])
    }
  }

  const soft = await findSoftExternalIdDuplicates({
    vndbId,
    bangumiId,
    steamId,
    excludePatchId: excludeId
  })
  for (const item of soft.duplicates) {
    matchedFields.push(...item.matchedFields)
    addResult(item.uniqueId, item.name, item.matchedFields)
  }

  // title / alias match
  if (title) {
    const patch = await prisma.patch.findFirst({
      where: {
        ...excludeCurrentPatch,
        OR: [
          { name: { equals: title, mode: 'insensitive' } },
          {
            alias: {
              some: { name: { equals: title, mode: 'insensitive' } }
            }
          }
        ]
      },
      select: { unique_id: true, name: true }
    })
    if (patch) {
      matchedFields.push('title')
      addResult(patch.unique_id, patch.name, ['title'])
    }
  }

  if (duplicates.length > 0) {
    return {
      uniqueId: duplicates[0].uniqueId,
      matchedFields: [...new Set(matchedFields)],
      duplicates,
      softDuplicateTotal: soft.total,
      softDuplicatesTruncated: soft.truncated
    }
  }

  return {}
}
