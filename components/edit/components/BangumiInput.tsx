'use client'

import { useEffect, useState } from 'react'
import { Button, Input } from '@heroui/react'
import { FileText, Heading1 } from 'lucide-react'
import toast from 'react-hot-toast'
import { kunFetchPost } from '~/utils/kunFetch'
import { checkSoftDuplicateFetch } from '~/hooks/useSoftDuplicateConfirmation'
import { useExternalDataRequest } from '~/hooks/useExternalDataRequest'
import type { BeforeExternalFetch } from '~/utils/softExternalIds'
import { FetchPreview } from '~/components/edit/components/FetchPreview'
import {
  normalizeBangumiIdInput,
  parseBangumiIdInput
} from '~/utils/externalIds'
import {
  getBangumiPreferredTitle,
  removeTitleFromAliases
} from '~/utils/bangumiPreview'
import type { ClipboardEvent } from 'react'
import type {
  PatchFormDataSetter,
  PatchFormDataShape
} from '~/components/edit/types'
import type { BangumiDetailsResponse } from '~/types/api/externalCompanyData'

type BangumiPreview = BangumiDetailsResponse

interface Props<T extends PatchFormDataShape> {
  errors?: string
  data: T
  setData: PatchFormDataSetter<T>
  excludeId?: number
  onExternalFetched?: (source: 'bangumi', id?: string) => void
  beforeExternalFetch?: BeforeExternalFetch
  fetchData?: (bangumiId: string) => Promise<BangumiDetailsResponse | string>
  isReadOnly?: boolean
}

export const BangumiInput = <T extends PatchFormDataShape>({
  errors,
  data,
  setData,
  excludeId,
  onExternalFetched,
  fetchData,
  beforeExternalFetch,
  isReadOnly = false
}: Props<T>) => {
  const [preview, setPreview] = useState<BangumiPreview | null>(null)
  const beginRequest = useExternalDataRequest(data, excludeId)

  useEffect(() => {
    setPreview(null)
  }, [data.bangumiId])

  const handleFetch = async () => {
    if (isReadOnly) return
    let isCurrent = beginRequest()

    const rawInput = normalizeBangumiIdInput(data.bangumiId)
    if (!rawInput) {
      toast.error('Bangumi ID 不可为空')
      return
    }

    if (!/^\d+$/.test(rawInput)) {
      toast.error('Bangumi ID 必须为纯数字')
      return
    }

    const nextIds = { ...data, bangumiId: rawInput }
    if (data.bangumiId !== rawInput) {
      setData((current) => ({ ...current, bangumiId: rawInput }))
      isCurrent = beginRequest(nextIds)
    }
    if (
      !(await (beforeExternalFetch
        ? beforeExternalFetch(nextIds, {
            field: 'bangumiId',
            actionLabel: '获取 Bangumi 数据'
          })
        : checkSoftDuplicateFetch(
            nextIds,
            { field: 'bangumiId', actionLabel: '获取 Bangumi 数据' },
            excludeId
          ))) ||
      !isCurrent()
    )
      return

    try {
      toast('正在从 Bangumi 获取数据...')
      const result = fetchData
        ? await fetchData(rawInput)
        : await kunFetchPost<KunResponse<BangumiPreview>>('/edit/bangumi', {
            bangumiId: rawInput
          })

      if (!isCurrent()) return
      if (typeof result === 'string') {
        toast.error(result)
        return
      }

      const displayName = result.nameCn || result.name
      if (!displayName) {
        toast.error('未找到对应的 Bangumi 条目')
        return
      }

      setPreview(result)

      const extraAliases = [result.name, result.nameCn]
        .map((name) => name?.trim())
        .filter((name): name is string => !!name)
      setData((current) => ({
        ...current,
        bangumiId: rawInput,
        alias: [...new Set([...current.alias, ...extraAliases])].filter(
          (alias) => alias !== current.name
        ),
        bangumiTags: result.tags,
        bangumiDevelopers: result.developers
      }))
      onExternalFetched?.('bangumi', rawInput)

      toast.success(`确认: ${displayName}`)
    } catch {
      if (!isCurrent()) return
      setPreview(null)
      toast.error('Bangumi API 请求失败, 请稍后重试')
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (isReadOnly) return

    const id = parseBangumiIdInput(event.clipboardData.getData('text'))
    if (!id) {
      return
    }

    event.preventDefault()
    setData({ ...data, bangumiId: id })
  }

  const applySummaryToIntroduction = () => {
    if (isReadOnly) return

    const summary = preview?.summary.trim()
    if (!summary) {
      toast.error('Bangumi 简介为空')
      return
    }

    setData((current) => ({
      ...current,
      introduction: summary
    }))
    toast.success('已填入游戏简介')
  }

  const applyTitleToName = () => {
    if (isReadOnly) return

    if (!preview) {
      return
    }

    const title = getBangumiPreferredTitle(preview)
    if (!title) {
      toast.error('Bangumi 标题为空')
      return
    }

    setData((current) => ({
      ...current,
      name: title,
      alias: removeTitleFromAliases(current.alias, title)
    }))
    toast.success('已填入游戏标题')
  }

  return (
    <div className="w-full space-y-2">
      <h2 className="text-xl">Bangumi ID (可选)</h2>
      <Input
        variant="underlined"
        labelPlacement="outside"
        placeholder="请输入 Bangumi 条目 ID, 例如 172612"
        value={data.bangumiId}
        isReadOnly={isReadOnly}
        onChange={(event) =>
          setData({ ...data, bangumiId: event.target.value })
        }
        onPaste={isReadOnly ? undefined : handlePaste}
        isInvalid={!!errors}
        errorMessage={errors}
      />
      <div className="flex items-center gap-2 text-sm">
        {data.bangumiId && (
          <Button
            color="primary"
            size="sm"
            isDisabled={isReadOnly}
            onPress={handleFetch}
          >
            获取 Bangumi 数据
          </Button>
        )}
        {preview?.summary && (
          <Button
            color="secondary"
            size="sm"
            variant="flat"
            isDisabled={isReadOnly}
            startContent={<FileText size={16} />}
            onPress={applySummaryToIntroduction}
          >
            填入简介
          </Button>
        )}
        {preview && (
          <Button
            color="secondary"
            size="sm"
            variant="flat"
            isDisabled={isReadOnly}
            startContent={<Heading1 size={16} />}
            onPress={applyTitleToName}
          >
            插入标题
          </Button>
        )}
      </div>
      {preview && (
        <FetchPreview
          fields={[
            { label: '名称', value: preview.name },
            { label: '中文名', value: preview.nameCn },
            { label: '简介', value: preview.summary },
            { label: '标签', value: preview.tags },
            { label: '开发商', value: preview.developers }
          ]}
        />
      )}
    </div>
  )
}
