import { MAX_PUBLIC_PATCH_ID } from '~/constants/admin'
import { prisma } from '~/prisma/index'
import { parsePatchLookupInput } from '~/utils/patch/parsePatchLookupInput'
import type { Prisma } from '@prisma/client'
import type { z } from 'zod'
import type {
  AdminPatchLookupItem,
  AdminPatchLookupResponse
} from '~/types/api/admin'
import type { adminPatchLookupSchema } from '~/validations/admin'

const publicIds = { gte: 1, lte: MAX_PUBLIC_PATCH_ID }
const patchSelect = {
  id: true,
  unique_id: true,
  name: true,
  banner: true,
  content_limit: true,
  released: true,
  resource_count: true
} satisfies Prisma.patchSelect

type LookupRow = Prisma.patchGetPayload<{ select: typeof patchSelect }> & {
  alias?: { name: string }[]
}

const toItem = (patch: LookupRow): AdminPatchLookupItem => ({
  id: patch.id,
  uniqueId: patch.unique_id,
  name: patch.name,
  banner: patch.banner,
  contentLimit: patch.content_limit,
  released: patch.released,
  resourceCount: patch.resource_count,
  matchedAlias: patch.alias?.[0]?.name ?? null
})

export const lookupAdminPatches = async ({
  q,
  excludePatchId,
  limit
}: z.infer<
  typeof adminPatchLookupSchema
>): Promise<AdminPatchLookupResponse> => {
  const parsed = parsePatchLookupInput(q)
  const parsedKind = parsed.kind
  if ('reason' in parsed) return { items: [], parsedKind, hint: parsed.reason }
  if (parsedKind === 'empty') return { items: [], parsedKind }

  const matches: LookupRow[] = []
  let exact: Prisma.patchWhereInput | undefined
  if ('exactUniqueId' in parsed && parsed.exactUniqueId) {
    exact = { unique_id: parsed.exactUniqueId, id: publicIds }
  } else if ('exactId' in parsed && parsed.exactId) {
    exact = { id: parsed.exactId }
  }
  if (exact) {
    const patch = await prisma.patch.findFirst({
      where: { ...exact, status: 0 },
      select: patchSelect
    })
    if (patch) matches.push(patch)
  }

  if ('keyword' in parsed) {
    // PostgreSQL LIKE treats these characters as escapes or wildcards.
    const keyword = parsed.keyword.replace(/[\\%_]/g, '\\$&')
    const contains = { contains: keyword, mode: 'insensitive' } as const
    const filters = [
      { name: { startsWith: keyword, mode: 'insensitive' } },
      { name: contains },
      { alias: { some: { name: contains } } }
    ] satisfies Prisma.patchWhereInput[]

    // Fill each rank before considering the next, allowing one slot for the source.
    const capacity = excludePatchId ? limit + 1 : limit
    for (const filter of filters) {
      if (matches.length >= capacity) break
      const rows = await prisma.patch.findMany({
        where: {
          ...filter,
          status: 0,
          id: { ...publicIds, notIn: matches.map((patch) => patch.id) }
        },
        select: {
          ...patchSelect,
          alias: filter.alias && {
            where: filter.alias.some,
            orderBy: { id: 'asc' },
            take: 1,
            select: { name: true }
          }
        },
        orderBy: { id: 'desc' },
        take: capacity - matches.length
      })
      matches.push(...rows)
    }
  }

  const targets = matches.filter((patch) => patch.id !== excludePatchId)
  return {
    items: targets.slice(0, limit).map(toItem),
    parsedKind,
    hint:
      targets.length < matches.length ? '该条目正是当前资源所在条目' : undefined
  }
}
