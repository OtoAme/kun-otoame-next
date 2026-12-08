'use client'

import { Button, Input } from '@heroui/react'
import toast from 'react-hot-toast'
import { fetchVNDBDetails } from '~/utils/vndb'
import { checkSoftDuplicateFetch } from '~/hooks/useSoftDuplicateConfirmation'
import { useExternalDataRequest } from '~/hooks/useExternalDataRequest'
import type { BeforeExternalFetch } from '~/utils/softExternalIds'
import { normalizeVndbIdInput, parseVndbIdInput } from '~/utils/externalIds'
import type { ClipboardEvent } from 'react'
import type {
  PatchFormDataSetter,
  PatchFormDataShape
} from '~/components/edit/types'
import type { VndbDetailsResponse } from '~/types/api/externalCompanyData'

interface Props<T extends PatchFormDataShape> {
  errors: string | undefined
  data: T
  setData: PatchFormDataSetter<T>
  onExternalFetched?: (source: 'vndb', id?: string) => void
  beforeExternalFetch?: BeforeExternalFetch
  fetchDetails?: (vndbId: string) => Promise<VndbDetailsResponse | string>
  excludeId?: number
  isReadOnly?: boolean
}

export const VNDBInput = <T extends PatchFormDataShape>({
  errors,
  data,
  setData,
  excludeId,
  onExternalFetched,
  beforeExternalFetch,
  fetchDetails = fetchVNDBDetails,
  isReadOnly = false
}: Props<T>) => {
  const beginRequest = useExternalDataRequest(data, excludeId)

  const handleFetchData = async () => {
    if (isReadOnly) return
    let isCurrent = beginRequest()

    const rawInput = normalizeVndbIdInput(data.vndbId ?? '')
    if (!rawInput) {
      toast.error('VNDB ID 不可为空')
      return
    }

    const normalizedInput = rawInput.toLowerCase()
    if (!/^v\d+$/.test(normalizedInput)) {
      toast.error('VNDB ID 需要以 v 开头')
      return
    }

    const nextIds = { ...data, vndbId: normalizedInput }
    if (data.vndbId !== normalizedInput) {
      setData((current) => ({ ...current, vndbId: normalizedInput }))
      isCurrent = beginRequest(nextIds)
    }
    if (
      !(await (beforeExternalFetch
        ? beforeExternalFetch(nextIds, {
            field: 'vndbId',
            actionLabel: '获取 VNDB 数据'
          })
        : checkSoftDuplicateFetch(
            nextIds,
            { field: 'vndbId', actionLabel: '获取 VNDB 数据' },
            excludeId
          ))) ||
      !isCurrent()
    )
      return

    // Fetch VNDB data regardless
    try {
      toast('正在从 VNDB 获取数据...')
      const result = await fetchDetails(normalizedInput)
      if (!isCurrent()) return
      if (typeof result === 'string') {
        toast.error(result)
        return
      }
      const { titles, released, tags, developers } = result

      setData((current) => ({
        ...current,
        vndbId: normalizedInput,
        alias: [...new Set([...current.alias, ...titles])].filter(
          (title) => title !== current.name
        ),
        released:
          current.vndbRelationId &&
          current.released &&
          !['unknown', 'TBA'].includes(current.released)
            ? current.released
            : released || current.released,
        vndbTags: tags ?? [],
        vndbDevelopers: developers
      }))
      onExternalFetched?.('vndb', normalizedInput)

      toast.success('获取数据成功! 已为您自动添加游戏别名')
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
        toast.error('VNDB API 请求失败, 请稍后重试')
      }
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (isReadOnly) return

    const id = parseVndbIdInput(event.clipboardData.getData('text'))
    if (!id) {
      return
    }

    event.preventDefault()
    setData({ ...data, vndbId: id })
  }

  return (
    <div className="w-full space-y-2">
      <h2 className="text-xl">VNDB ID (可选)</h2>
      <Input
        variant="underlined"
        labelPlacement="outside"
        placeholder="请输入 VNDB ID, 例如 v19658"
        value={data.vndbId}
        isReadOnly={isReadOnly}
        onChange={(e) => setData({ ...data, vndbId: e.target.value })}
        onPaste={isReadOnly ? undefined : handlePaste}
        isInvalid={!!errors}
        errorMessage={errors}
      />
      <p className="text-sm">
        提示: VNDB ID 需要 VNDB 官网 (vndb.org)
        获取，当进入对应游戏的页面，游戏页面的 URL (形如
        https://vndb.org/v19658) 中的 v19658 就是 VNDB ID
      </p>
      <p className="text-sm text-default-500">
        我们强烈建议您填写 VNDB ID 以确保游戏不重复, 获取 VNDB ID
        将会自动生成游戏发售日期与游戏别名
      </p>
      <p className="text-sm text-default-500">
        <b>您可以不填写 VNDB ID 发布游戏, 但是您需要自行检查游戏是否重复</b>
      </p>
      <div className="flex flex-col gap-2">
        <div className="flex items-center text-sm">
          {data.vndbId && (
            <Button
              className="mr-4"
              color="primary"
              size="sm"
              isDisabled={isReadOnly}
              onPress={handleFetchData}
            >
              获取 VNDB 数据
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
