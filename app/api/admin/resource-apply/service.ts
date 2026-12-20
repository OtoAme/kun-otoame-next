import { RESOURCE_REVIEW_CHANGED } from '~/constants/admin'
import { notifyFollowedPublication } from '~/app/api/utils/followedPublication'
import { closeLinkCases } from '~/app/api/case/linkHealth'
import {
  lockResourceForMutation,
  lockPatchForResourceWrite,
  resourcePostCommit,
  ResourceMutationError,
  runResourceMutation
} from '~/app/api/patch/resource/mutation'
import { z } from 'zod'
import { lockResourceForLinkChanges } from '~/app/api/patch/resource/maintenance/service'
import { createMessage } from '~/app/api/utils/message'
import {
  approvePatchResourceSchema,
  declinePatchResourceSchema
} from '~/validations/admin'
import {
  deletePatchResourceLink,
  deletePatchResourceCache,
  updatePatchAttributes
} from '~/app/api/patch/resource/_helper'

type Review = z.infer<typeof approvePatchResourceSchema>

const reviewResource = async (
  input: Review,
  adminUid: number,
  reason?: string
) => {
  const { resourceId } = input
  const approving = reason === undefined
  try {
    const result = await runResourceMutation(async (tx) => {
      const current = await lockResourceForMutation(tx, resourceId)
      if (!current) throw new ResourceMutationError('该资源不存在', 404)
      if (current.status !== 2)
        throw new ResourceMutationError('当前资源状态无需审核')
      if (
        current.patch_id !== input.expectedPatchId ||
        current.updated.getTime() !== Date.parse(input.expectedUpdatedAt)
      ) {
        throw new ResourceMutationError(RESOURCE_REVIEW_CHANGED, 409)
      }
      const admin = await tx.user.findUnique({
        where: { id: adminUid },
        select: { name: true }
      })
      if (!admin) throw new ResourceMutationError('管理员不存在', 403)
      const where = {
        id: resourceId,
        status: 2,
        patch_id: current.patch_id,
        updated: current.updated
      }
      const now = new Date()
      if (approving) {
        await lockPatchForResourceWrite(tx, current.patch_id)
      } else {
        await lockResourceForLinkChanges(tx, current)
        await closeLinkCases(tx, {
          resourceIds: [resourceId],
          resolution: 'link_removed',
          actorType: 'staff',
          actorId: adminUid,
          now
        })
      }
      const claimed = approving
        ? await tx.patch_resource.updateMany({
            where,
            data: { status: 0, updated: now }
          })
        : await tx.patch_resource.deleteMany({ where })
      if (claimed.count !== 1)
        throw new ResourceMutationError('当前资源状态无需审核')
      const uniqueId = await updatePatchAttributes(current.patch_id, tx)
      const resourceTypeName =
        current.section === 'galgame' ? '游戏资源' : '补丁资源'
      const resultText = approving
        ? '已通过审核，感谢你的分享！'
        : `未通过审核，原因：${reason}`
      await createMessage(
        {
          event_type: 'resource-result',
          actor_id: adminUid,
          type: 'system',
          content: `你上传的${resourceTypeName}「${current.name || current.patch.name}」${resultText}`,
          recipient_id: current.user_id,
          link: approving ? `/${current.patch.unique_id}` : '/'
        },
        tx
      )
      if (approving)
        await notifyFollowedPublication(current.patch_id, resourceId, tx)
      const action = approving ? '审核通过' : '拒绝'
      await tx.admin_log.create({
        data: {
          type: approving ? 'resource_apply_approve' : 'resource_apply_decline',
          user_id: adminUid,
          content: `管理员 ${admin.name} ${action}了一条${resourceTypeName}\n\n${approving ? '' : `拒绝原因:${reason}\n`}Galgame 名称:${current.patch.name}\n资源 ID:${current.id}\n资源标题:${current.name}\n上传用户:${current.user.name}`
        }
      })
      return {
        uniqueId,
        s3Contents: approving
          ? []
          : [
              ...new Set(
                current.links
                  .filter((link) => link.storage === 's3')
                  .map((link) => link.content)
              )
            ]
      }
    })
    await resourcePostCommit('review-resource-cache', () =>
      deletePatchResourceCache(result.uniqueId)
    )
    for (const content of result.s3Contents) {
      await resourcePostCommit('decline-resource-object', () =>
        deletePatchResourceLink(content)
      )
    }
    return {}
  } catch (error) {
    if (error instanceof ResourceMutationError) return error.message
    throw error
  }
}

export const approvePatchResource = (input: Review, adminUid: number) =>
  reviewResource(input, adminUid)

export const declinePatchResource = (
  input: z.infer<typeof declinePatchResourceSchema>,
  adminUid: number
) => reviewResource(input, adminUid, input.reason)
