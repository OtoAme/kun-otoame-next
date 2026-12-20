import { Prisma } from '@prisma/client'
import { cleanupLocalUpload, deleteFileFromS3, uploadFileToS3 } from '~/lib/s3'
import { getS3PublicBaseUrl, getS3PublicBases } from '~/lib/s3Url'
import {
  consumeUpload,
  finalizeUpload,
  releaseUploadConsumeLock
} from '~/lib/redis'
import {
  invalidatePatchContentCache,
  invalidatePatchListCaches
} from '~/app/api/patch/cache'
import { prisma as globalPrisma } from '~/prisma/index'
import { logResourceFailure } from '~/app/api/workspace/diagnostics'
import {
  buildPatchResourceAttributes,
  createVisiblePatchResourceWhere,
  patchResourceAttributeSelect
} from '~/utils/patchResourceAttributes'

export type UploadedPatchResource = {
  uploadId: string
  consumeToken: string
  s3Key: string
  downloadLink: string
  localDir: string
  hash: string
  size: string
}

const getS3PublicUrlPrefix = () => {
  const base = getS3PublicBaseUrl()
  if (!base)
    throw new Error('Missing NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL')
  return `${base}/`
}

export const extractS3Key = (content: string) => {
  const bases = getS3PublicBases()

  for (const base of new Set(bases)) {
    const prefix = `${base}/`
    if (content.startsWith(prefix)) {
      return content.slice(prefix.length)
    }
  }

  return null
}

export const uploadPatchResource = async (
  patchId: number,
  uploadId: string,
  userId: number
): Promise<UploadedPatchResource | string> => {
  const publicUrlPrefix = getS3PublicUrlPrefix()
  const consumed = await consumeUpload(uploadId, userId)
  if (!consumed.ok) {
    if (consumed.code === 'ALREADY_CONSUMING') {
      return '资源正在提交中，请稍后重试'
    }
    if (consumed.code === 'OWNER_MISMATCH') {
      return '上传资源不属于当前用户'
    }
    return '本地临时文件存储未找到, 请重新上传文件'
  }

  const metadata = consumed.data
  const s3Key = `patch/${patchId}/resource/${metadata.hash}/${metadata.filename}`
  try {
    await uploadFileToS3(s3Key, metadata.path)
  } catch (error) {
    await releaseUploadConsumeLock(uploadId, consumed.token)
    throw error
  }
  const downloadLink = `${publicUrlPrefix}${s3Key}`

  return {
    uploadId,
    consumeToken: consumed.token,
    s3Key,
    downloadLink,
    localDir: metadata.localDir,
    hash: metadata.hash,
    size: metadata.size
  }
}

export const deletePatchResourceLink = async (
  content: string,
  excludeLinkIds: number[] = []
) => {
  const referencedCount = await globalPrisma.patch_resource_link.count({
    where: {
      content,
      ...(excludeLinkIds.length ? { id: { notIn: excludeLinkIds } } : {})
    }
  })
  if (referencedCount > 0) {
    return
  }

  const s3Key = extractS3Key(content)
  if (!s3Key) {
    logResourceFailure('delete_link.invalid_location')
    return
  }

  await deleteFileFromS3(s3Key)
}

export const compensateUploadedResources = async (
  resources: UploadedPatchResource[]
) => {
  await Promise.allSettled(
    resources.map((resource) => deleteFileFromS3(resource.s3Key))
  )
}

export const releaseUploadedResourceLocks = async (
  resources: UploadedPatchResource[]
) => {
  await Promise.allSettled(
    resources.map((resource) =>
      releaseUploadConsumeLock(resource.uploadId, resource.consumeToken)
    )
  )
}

export const finalizeUploadedResources = async (
  resources: UploadedPatchResource[],
  context: { userId: number; patchId: number; resourceId?: number }
) => {
  const results = await Promise.allSettled(
    resources.map((resource) =>
      finalizeUpload(resource.uploadId, resource.consumeToken)
    )
  )

  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      logResourceFailure('upload.finalize_failed', context, index)
      continue
    }

    if (!result.value.ok) {
      logResourceFailure('upload.finalize_failed', context, index)
    }
  }
}

export const cleanupUploadedResourceDirs = async (
  resources: UploadedPatchResource[],
  context: { userId: number; patchId: number; resourceId?: number }
) => {
  const results = await Promise.allSettled(
    resources.map((resource) => cleanupLocalUpload(resource.localDir))
  )

  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      logResourceFailure('upload.cleanup_failed', context, index)
    }
  }
}

export const sanitizeResourceLinksForAuditLog = <
  R extends {
    content?: string
    code?: string
    password?: string
    hash?: string
  }
>(
  links: R[] | undefined | null
): Omit<R, 'content' | 'code' | 'password' | 'hash'>[] => {
  if (!links) {
    return []
  }
  return links.map(({ content, code, password, hash, ...rest }) => rest)
}

export const sanitizeResourceForAuditLog = <R extends { links?: any[] }>(
  resource: R
) => ({
  ...resource,
  links: sanitizeResourceLinksForAuditLog(resource.links)
})

export const updatePatchAttributes = async (
  patchId: number,
  tx?: any,
  options?: { touchResourceUpdateTime?: boolean }
) => {
  if (tx)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM patch WHERE id = ${patchId} FOR NO KEY UPDATE`
    )
  const prisma = tx || globalPrisma
  const resources = await prisma.patch_resource.findMany({
    where: createVisiblePatchResourceWhere({ patch_id: patchId }),
    select: patchResourceAttributeSelect
  })

  const { type, language, platform } = buildPatchResourceAttributes(resources)

  const patch = await prisma.patch.update({
    where: { id: patchId },
    data: {
      ...(options?.touchResourceUpdateTime === false
        ? {}
        : { resource_update_time: new Date() }),
      type,
      language,
      platform
    },
    select: {
      unique_id: true
    }
  })

  return patch.unique_id
}

export const deletePatchResourceCache = async (uniqueId: string) => {
  const refreshed = await Promise.all([
    invalidatePatchContentCache(uniqueId),
    invalidatePatchListCaches()
  ])
  return refreshed.every((result) => result === true)
}
