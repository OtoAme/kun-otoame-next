'use client'

import { Button, Input } from '@heroui/react'
import toast from 'react-hot-toast'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { fetchVNDBDetails } from '~/utils/vndb'
import { checkSoftDuplicateFetch } from '~/hooks/useSoftDuplicateConfirmation'
import { useExternalDataRequest } from '~/hooks/useExternalDataRequest'
import type { BeforeExternalFetch } from '~/utils/softExternalIds'
import type { VndbDetailsResponse } from '~/types/api/externalCompanyData'
import {
  normalizeVndbRelationIdInput,
  parseVndbRelationIdInput
} from '~/utils/externalIds'
import type { ClipboardEvent } from 'react'
import type {
  PatchFormDataSetter,
  PatchFormDataShape
} from '~/components/edit/types'

interface RelationResponse {
  vndbId: string
  titles: string[]
  released: string
}

interface Props<T extends PatchFormDataShape> {
  errors?: string
  data: T
  setData: PatchFormDataSetter<T>
  excludeId?: number
  isReadOnly?: boolean
  beforeExternalFetch?: BeforeExternalFetch
  fetchDetails?: (
    id: string,
    relationId?: string
  ) => Promise<VndbDetailsResponse | string>
  onExternalFetched?: (source: 'vndb', id?: string, relationId?: string) => void
}

export const VNDBRelationInput = <T extends PatchFormDataShape>({
  errors,
  data,
  setData,
  excludeId,
  beforeExternalFetch,
  fetchDetails = fetchVNDBDetails,
  onExternalFetched,
  isReadOnly = false
}: Props<T>) => {
  const beginRequest = useExternalDataRequest(data, excludeId)
  const handleFetchRelation = async () => {
    if (isReadOnly) return
    let isCurrent = beginRequest()

    const rawInput = normalizeVndbRelationIdInput(data.vndbRelationId ?? '')
    if (!rawInput) {
      toast.error('VNDB Relation ID 不可为空')
      return
    }

    const normalized = rawInput.toLowerCase()
    if (!/^r\d+$/.test(normalized)) {
      toast.error('Relation ID 需要以 r 开头')
      return
    }

    try {
      toast('正在获取 Release 数据...')
      // A release remains hard-unique, including in the rewrite editor.
      const duplicate = await kunFetchGet<
        KunResponse<{ uniqueId?: string; matchedFields?: string[] }>
      >('/edit/duplicate', {
        vndbRelationId: normalized,
        ...(excludeId ? { excludeId: String(excludeId) } : {})
      })
      if (!isCurrent()) return
      if (typeof duplicate === 'string') {
        toast.error(duplicate)
        return
      }
      if (
        duplicate.uniqueId &&
        duplicate.matchedFields?.includes('vndbRelationId')
      ) {
        toast.error(
          `该 Release ID 已存在 (游戏 ID: ${duplicate.uniqueId}), Release ID 不可重复`
        )
        return
      }
      const relationResult = await kunFetchPost<KunResponse<RelationResponse>>(
        '/edit/vndb/relation',
        {
          relationId: normalized
        }
      )

      if (typeof relationResult === 'string') {
        toast.error(relationResult)
        return
      }

      const {
        vndbId,
        titles: relationTitles,
        released: relationReleased
      } = relationResult
      if (!isCurrent()) return

      const nextIds = { ...data, vndbId, vndbRelationId: normalized }
      // Only the IDs are staged before acknowledgement; metadata is untouched.
      // The parent guard can now display matches for the newly resolved work.
      if (vndbId !== data.vndbId || normalized !== data.vndbRelationId) {
        setData((current) => ({
          ...current,
          vndbId,
          vndbRelationId: normalized
        }))
      }
      isCurrent = beginRequest(nextIds)
      const allowed = await (beforeExternalFetch
        ? beforeExternalFetch(nextIds, {
            field: 'vndbRelationId',
            actionLabel: '获取 Release 数据'
          })
        : checkSoftDuplicateFetch(
            nextIds,
            { field: 'vndbRelationId', actionLabel: '获取 Release 数据' },
            excludeId
          ))
      if (!isCurrent()) return
      if (!allowed) return

      toast('正在同步 VNDB 数据...')
      const details = await fetchDetails(vndbId, normalized)
      if (!isCurrent()) return
      if (typeof details === 'string') {
        toast.error(details)
        return
      }
      const {
        titles: vnTitles,
        released: vnReleased,
        tags,
        developers
      } = details

      // Relation titles should be added to existing aliases (including those
      // previously fetched via VNDB ID), and relation release date should
      // always override the existing date (VN API returns the oldest release).
      setData((current) => {
        // Relation date takes highest priority, then VN date as fallback.
        const mergedReleased =
          (relationReleased && relationReleased !== 'TBA'
            ? relationReleased
            : null) ??
          vnReleased ??
          current.released

        return {
          ...current,
          vndbId,
          vndbRelationId: normalized,
          alias: [
            ...new Set([...current.alias, ...relationTitles, ...vnTitles])
          ],
          released: mergedReleased,
          vndbTags: tags ?? [],
          vndbDevelopers: developers
        }
      })
      onExternalFetched?.('vndb', vndbId, normalized)

      toast.success('已获取 Release 数据! 并完成 VNDB 同步')
    } catch (error) {
      if (!isCurrent()) return
      console.error(error)
      if (
        error instanceof Error &&
        (error.message === 'VNDB_API_ERROR' ||
          error.message === 'VNDB_NOT_FOUND')
      ) {
        const message =
          error.message === 'VNDB_NOT_FOUND'
            ? '未找到对应的 VNDB 数据'
            : 'VNDB API 请求失败, 请稍后重试'
        toast.error(message)
      } else {
        toast.error('获取 Release 数据失败, 请稍后重试')
      }
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (isReadOnly) return

    const id = parseVndbRelationIdInput(event.clipboardData.getData('text'))
    if (!id) {
      return
    }

    event.preventDefault()
    setData({ ...data, vndbRelationId: id })
  }

  return (
    <div className="w-full space-y-2">
      <h2 className="text-xl">VNDB Relation ID (可选)</h2>
      <Input
        variant="underlined"
        labelPlacement="outside"
        placeholder="请输入 Release ID, 例如 r5879"
        value={data.vndbRelationId}
        isReadOnly={isReadOnly}
        onChange={(e) => setData({ ...data, vndbRelationId: e.target.value })}
        onPaste={isReadOnly ? undefined : handlePaste}
        isInvalid={!!errors}
        errorMessage={errors}
      />
      <p className="text-sm text-default-500">
        Relation ID 可用于发布特定版本 (如移植、合集等)
        的信息，我们会自动读取关联 VN 的数据并保留当前版本的标题与发售日期
      </p>
      <div className="flex items-center text-sm">
        {data.vndbRelationId && (
          <Button
            className="mr-4"
            color="primary"
            size="sm"
            isDisabled={isReadOnly}
            onPress={handleFetchRelation}
          >
            获取 Release 数据
          </Button>
        )}
      </div>
    </div>
  )
}
