import type { z } from 'zod'
import { prisma } from '~/prisma/index'
import { CASE_UNRESOLVED_STATUSES } from '~/constants/case'
import { ResourceMutationError } from '~/app/api/patch/resource/mutation'
import {
  moveResource,
  samePatch,
  permissionLost,
  MovePermissionError,
  type BatchAuthorNotices,
  type CommittedMove
} from '~/lib/resource/moveService'
import {
  moveCacheResult,
  refreshMovedResources
} from '~/lib/resource/moveCache'
import type {
  AdminResourceMovePreflightResponse,
  AdminResourceMoveResponse,
  AdminResourceMoveResult
} from '~/types/api/admin'
import type { adminResourceMoveSchema } from '~/validations/admin'

export const preflightResourceMove = async (
  resourceId: number
): Promise<AdminResourceMovePreflightResponse | string> => {
  const resource = await prisma.patch_resource.findUnique({
    where: { id: resourceId },
    select: {
      id: true,
      name: true,
      section: true,
      status: true,
      updated: true,
      patch_id: true,
      publisher_left_at: true,
      patch: { select: { unique_id: true, name: true, content_limit: true } }
    }
  })
  if (!resource) return '未找到该资源'
  const [cases, linkedHelpPostCount] = await Promise.all([
    prisma.ops_case.findMany({
      where: {
        target_type: 'resource',
        target_id: resourceId,
        kind: 'resource_wrong_patch',
        status: { in: [...CASE_UNRESOLVED_STATUSES] }
      },
      orderBy: { id: 'asc' },
      select: { id: true, revision: true, status: true, created: true }
    }),
    prisma.help_post.count({
      where: {
        resource_id: resourceId,
        patch_id: resource.patch_id,
        deleted_at: null
      }
    })
  ])
  return {
    resource: {
      id: resource.id,
      name: resource.name,
      section: resource.section,
      status: resource.status,
      updatedAt: resource.updated.toISOString(),
      patchId: resource.patch_id,
      patchUniqueId: resource.patch.unique_id,
      patchName: resource.patch.name,
      patchContentLimit: resource.patch.content_limit,
      publisherLeftAt: resource.publisher_left_at?.toISOString() ?? null
    },
    unresolvedWrongPatchCases: cases.map((row) => ({
      ...row,
      created: row.created.toISOString()
    })),
    linkedHelpPostCount
  }
}

export const moveAdminResources = async (
  input: z.infer<typeof adminResourceMoveSchema>,
  adminId: number,
  sessionActive: () => Promise<boolean>
): Promise<AdminResourceMoveResponse> => {
  const { items, closeWrongPatchCase, ...target } = input
  const results: AdminResourceMoveResult[] = []
  const notices: BatchAuthorNotices = new Map()
  const pending: CommittedMove[] = []
  const failedRefresh: CommittedMove[] = []
  const flush = async () => {
    if (!pending.length) return
    const segment = pending.splice(0)
    try {
      if (await refreshMovedResources(segment)) return
    } catch {
      // The commits stand even when invalidation is unavailable.
    }
    failedRefresh.push(...segment)
  }
  let stopped = ''
  try {
    for (const item of items) {
      const { resourceId } = item
      if (
        !stopped &&
        results.length &&
        !(await sessionActive().catch(() => false))
      )
        stopped = permissionLost
      if (stopped) {
        results.push({ resourceId, status: 'not_started', message: stopped })
        continue
      }
      try {
        const move = await moveResource(
          {
            ...item,
            ...target,
            closeCase: closeWrongPatchCase && {
              ...closeWrongPatchCase,
              mode: 'linked_checkbox'
            },
            batchAuthorNoticeState: items.length > 1 ? notices : undefined
          },
          adminId
        )
        if (move.outcome === 'already_in_target') {
          results.push({
            resourceId,
            status: items.length === 1 ? 'failed' : 'skipped',
            message: samePatch
          })
          continue
        }
        pending.push(move)
        if (move.authorNotice) notices.set(move.authorId, move.authorNotice)
        results.push({
          resourceId,
          status: 'moved',
          message: '资源已移动',
          skippedLinkContexts: move.skippedLinkContexts
        })
        if (
          move.isPublic &&
          (move.crossRating ||
            pending.filter((entry) => entry.isPublic).length >= 10)
        )
          await flush()
      } catch (error) {
        if (error instanceof MovePermissionError) stopped = permissionLost
        else if (!(error instanceof ResourceMutationError))
          stopped = '服务暂时不可用，后续项目未执行'
        results.push({
          resourceId,
          status: 'failed',
          message:
            error instanceof ResourceMutationError
              ? error.message
              : '移动结果未确认，请刷新核对'
        })
      }
    }
  } finally {
    await flush()
  }
  return { results, ...moveCacheResult(failedRefresh, adminId) }
}
