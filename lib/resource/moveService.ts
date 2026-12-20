import { Prisma, type PrismaClient } from '@prisma/client'
import type { z } from 'zod'
import {
  MAX_PUBLIC_PATCH_ID,
  RESOURCE_MOVE_REASON_MAP,
  type ResourceMoveReason
} from '~/constants/admin'
import { CASE_UNRESOLVED_STATUSES } from '~/constants/case'
import { lockLinkMaintenance } from '~/app/api/patch/resource/maintenance/service'
import {
  lockRelatedResourceCases,
  ResourceMutationError,
  runResourceMutation,
  type RelatedResourceCase
} from '~/app/api/patch/resource/mutation'
import { updatePatchAttributes } from '~/app/api/patch/resource/_helper'
import {
  linkContextMatchesTarget,
  readLatestLinkCaseContext
} from '~/app/api/case/linkHealth'
import { closeCaseInternal } from '~/app/api/case/service'
import {
  advanceNotificationSequences,
  createMessage,
  lockNotificationAccounts
} from '~/app/api/utils/message'
import { resourceCardHref } from '~/utils/patch/resourceHref'
import type {
  resourceMoveSnapshotSchema,
  resourceMoveTargetSchema
} from '~/validations/admin'

type Tx = Prisma.TransactionClient
type NoticeState = { messageId: number; count: number }
export type BatchAuthorNotices = Map<number, NoticeState>
export type ResourceMoveInput = z.infer<typeof resourceMoveSnapshotSchema> &
  z.infer<typeof resourceMoveTargetSchema> & {
    reason?: ResourceMoveReason
    closeCase?: {
      caseId: number
      expectedRevision: number
      note?: string
      mode: 'case_entry' | 'linked_checkbox'
    }
    batchAuthorNoticeState?: ReadonlyMap<number, NoticeState>
  }

type ResourceRow = {
  id: number
  patch_id: number
  user_id: number
  status: number
  section: string
  name: string
  publisher_left_at: Date | null
  updated: Date
}
type LinkRow = {
  id: number
  resource_id: number
  version: number
  storage: string
  health: string
  evidence_round: number
  health_changed_at: Date | null
}
type PatchRow = {
  id: number
  unique_id: string
  name: string
  status: number
  content_limit: string
}
const unresolved = new Set<string>(CASE_UNRESOLVED_STATUSES)
const changed = '该资源状态或所属条目已变化，请刷新重新确认'
export const samePatch = '目标条目必须与当前条目不同'
export const permissionLost = '登录状态或管理员权限已失效，后续项目未执行'
export class MovePermissionError extends ResourceMutationError {
  constructor() {
    super(permissionLost, 403)
  }
}

const syncLinkContexts = async (
  tx: Tx,
  cases: RelatedResourceCase[],
  links: LinkRow[],
  fromPatchId: number,
  toPatchId: number,
  now: Date
) => {
  let skipped = 0
  for (const row of cases) {
    if (
      row.target_type !== 'link' ||
      !unresolved.has(row.status) ||
      !['link_suspect', 'link_disputed'].includes(row.kind) ||
      row.source !== 'system' ||
      row.reporter_id !== null
    )
      continue
    const link = links.find((item) => item.id === row.target_id)
    const latest = await readLatestLinkCaseContext(tx, row.id)
    if (
      !link ||
      !latest ||
      row.dedup_key !== `link:${link.id}:v:${link.version}` ||
      row.kind !== `link_${latest.context.health}` ||
      !linkContextMatchesTarget(latest.context, {
        ...link,
        patch_id: fromPatchId
      })
    ) {
      skipped++
      continue
    }
    await tx.ops_case_message.create({
      data: {
        case_id: row.id,
        kind: 'system',
        author_id: null,
        event: 'resource_moved',
        created: new Date(Math.max(now.getTime(), latest.created.getTime())),
        body: '资源已移动，链接事项的条目上下文已同步更新。',
        payload: {
          link_health: { ...latest.context, patchId: toPatchId },
          actor_type: 'staff',
          from_patch_id: fromPatchId,
          to_patch_id: toPatchId
        }
      }
    })
  }
  return skipped
}

const notifyAuthor = async (
  tx: Tx,
  notice: {
    recipient_id: number
    actor_id: number
    content: string
    link: string
  },
  targetName: string,
  previous?: NoticeState
): Promise<NoticeState | null> => {
  const recipient_id = notice.recipient_id
  const event = {
    type: 'system' as const,
    event_type: 'content-adjusted' as const,
    recipient_id
  }
  if (previous) {
    const accounts = await lockNotificationAccounts(tx, [
      recipient_id,
      notice.actor_id
    ])
    if (!accounts.has(recipient_id)) return null
    const where = { id: previous.messageId, recipient_id, status: 0 }
    const message = await tx.user_message.findFirst({
      where,
      select: { content_version: true }
    })
    if (message) {
      const count = previous.count + 1
      const merged = await tx.user_message.updateMany({
        where: { ...where, content_version: message.content_version },
        data: {
          aggregate_count: { increment: 1 },
          content_version: { increment: 1 },
          link: '/workspace/resources',
          content: `管理员将你发布的 ${count} 份资源移动到了游戏条目「${targetName}」。`
        }
      })
      if (merged.count === 1) {
        await advanceNotificationSequences(tx, [event])
        return { messageId: previous.messageId, count }
      }
    }
  }
  const message = await createMessage({ ...event, ...notice }, tx)
  return message ? { messageId: message.id, count: 1 } : null
}

export const moveResource = (
  input: ResourceMoveInput,
  adminId: number,
  options: { db?: PrismaClient; now?: Date } = {}
) =>
  runResourceMutation(async (tx) => {
    const { resourceId, targetPatchId, closeCase } = input
    const [row] = await tx.$queryRaw<ResourceRow[]>(Prisma.sql`
    SELECT id, patch_id, user_id, status, section, name, publisher_left_at, updated
    FROM patch_resource WHERE id=${resourceId} FOR NO KEY UPDATE
  `)
    if (!row) throw new ResourceMutationError('未找到该资源', 404)
    if (row.patch_id === targetPatchId)
      return { outcome: 'already_in_target' as const }
    if (
      row.patch_id !== input.expectedFromPatchId ||
      row.status !== input.expectedStatus ||
      row.updated.getTime() !== Date.parse(input.expectedUpdatedAt)
    )
      throw new ResourceMutationError(changed)
    const fromPatchId = row.patch_id
    const links = await tx.$queryRaw<LinkRow[]>(Prisma.sql`
    SELECT id, resource_id, version, storage, health, evidence_round, health_changed_at
    FROM patch_resource_link WHERE resource_id=${resourceId}
    ORDER BY id ASC FOR NO KEY UPDATE OF patch_resource_link NOWAIT
  `)
    const linkIds = links.map((link) => link.id)
    await lockLinkMaintenance(tx, linkIds)
    const relatedCases = await lockRelatedResourceCases(tx, resourceId, linkIds)
    const patchIds = [fromPatchId, targetPatchId].sort((a, b) => a - b)
    const patches = await tx.$queryRaw<PatchRow[]>(Prisma.sql`
    SELECT id, unique_id, name, status, content_limit FROM patch
    WHERE id IN (${Prisma.join(patchIds)}) ORDER BY id ASC FOR NO KEY UPDATE NOWAIT
  `)
    const from = patches.find((patch) => patch.id === fromPatchId)
    const target = patches.find((patch) => patch.id === targetPatchId)
    if (!from) throw new ResourceMutationError(changed)
    if (
      !target ||
      target.status !== 0 ||
      target.id < 1 ||
      target.id > MAX_PUBLIC_PATCH_ID
    )
      throw new ResourceMutationError('目标条目不存在或不可用')
    if (
      from.content_limit !== input.expectedFromContentLimit ||
      target.content_limit !== input.expectedTargetContentLimit
    )
      throw new ResourceMutationError('条目内容分级已变化，请刷新重新确认')
    const crossRating = from.content_limit !== target.content_limit
    if (crossRating && input.crossRatingConfirmed !== true)
      throw new ResourceMutationError('跨内容分级移动需要先勾选确认')
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM help_post WHERE resource_id=${resourceId} AND patch_id=${fromPatchId} ORDER BY id ASC FOR NO KEY UPDATE`
    )
    const [admin] = await tx.$queryRaw<
      { id: number; name: string; role: number; status: number }[]
    >(Prisma.sql`
    SELECT id,name,role,status FROM "user" WHERE id=${adminId} FOR SHARE NOWAIT
  `)
    if (!admin || !(admin.role >= 3) || admin.status === 2)
      throw new MovePermissionError()
    if (closeCase) {
      const current = relatedCases.find((item) => item.id === closeCase.caseId)
      if (
        !current ||
        current.kind !== 'resource_wrong_patch' ||
        current.target_type !== 'resource' ||
        current.target_id !== row.id ||
        current.owner_type !== 'staff' ||
        !unresolved.has(current.status) ||
        current.revision !== closeCase.expectedRevision
      )
        throw new ResourceMutationError('关联问题已变化，请刷新重新确认')
    }
    const now = options.now ?? new Date()
    const data = { patch_id: targetPatchId, updated: now }
    const moved = await tx.patch_resource.updateMany({
      where: {
        id: resourceId,
        patch_id: fromPatchId,
        status: row.status,
        updated: row.updated
      },
      data
    })
    if (moved.count !== 1) throw new ResourceMutationError(changed)
    await tx.patch_resource_access.updateMany({
      where: { resource_id: resourceId },
      data
    })
    if (linkIds.length) {
      const linkUpdate = {
        where: { resource_id: resourceId, link_id: { in: linkIds } },
        data: { patch_id: targetPatchId }
      }
      await tx.patch_resource_link_check.updateMany(linkUpdate)
      await tx.patch_resource_link_maintenance.updateMany(linkUpdate)
    }
    await tx.help_post.updateMany({
      where: { resource_id: resourceId, patch_id: fromPatchId },
      data: { resource_id: null, updated: now }
    })
    if (relatedCases.length)
      await tx.ops_case.updateMany({
        where: { id: { in: relatedCases.map((item) => item.id) } },
        data
      })
    const skippedLinkContexts = await syncLinkContexts(
      tx,
      relatedCases,
      links,
      fromPatchId,
      targetPatchId,
      now
    )
    if (row.status === 0) {
      for (const id of patchIds)
        await updatePatchAttributes(id, tx, {
          touchResourceUpdateTime: id === targetPatchId
        })
    }
    const notice =
      row.publisher_left_at || row.user_id === adminId
        ? null
        : {
            actor_id: adminId,
            recipient_id: row.user_id,
            content: `管理员将你发布的资源「${row.name || from.name}」移动到了游戏条目「${target.name}」。`,
            link:
              row.status === 0
                ? resourceCardHref(target.unique_id, row.id)
                : `/workspace/resources/${row.id}`
          }
    const reason = RESOURCE_MOVE_REASON_MAP[input.reason ?? 'wrong_patch']
    await tx.admin_log.create({
      data: {
        type: closeCase ? 'case_resource_move' : 'resource_move',
        user_id: adminId,
        content: `管理员 ${admin.name}${closeCase ? `通过问题 #${closeCase.caseId}` : ''}移动资源 #${row.id}「${row.name}」（状态 ${row.status}），#${from.id} (${from.unique_id}) -> #${target.id} (${target.unique_id})，原因：${reason}`
      }
    })
    let authorNotice: NoticeState | null = null
    if (closeCase) {
      const closed = await closeCaseInternal(tx, {
        caseId: closeCase.caseId,
        expectedStatuses: [...CASE_UNRESOLVED_STATUSES],
        resolution: 'moved',
        actorType: 'staff',
        actorId: adminId,
        event: 'moved',
        body: closeCase.note || undefined,
        payload: {
          resource_id: resourceId,
          from_patch_id: fromPatchId,
          to_patch_id: targetPatchId
        },
        moveAuthorNotice: notice,
        now
      })
      if (!closed.changed) throw new ResourceMutationError(closed.reason)
    } else if (notice) {
      authorNotice = await notifyAuthor(
        tx,
        notice,
        target.name,
        input.batchAuthorNoticeState?.get(row.user_id)
      )
    }
    return {
      outcome: 'moved' as const,
      fromPatchId,
      toPatchId: targetPatchId,
      uniqueIds: [from.unique_id, target.unique_id],
      authorId: row.user_id,
      authorNotice,
      isPublic: row.status === 0,
      crossRating,
      skippedLinkContexts
    }
  }, options.db)

export type CommittedMove = Extract<
  Awaited<ReturnType<typeof moveResource>>,
  { outcome: 'moved' }
>
