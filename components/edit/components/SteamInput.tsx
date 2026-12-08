'use client'

import { useEffect, useState } from 'react'
import { Button, Input } from '@heroui/react'
import toast from 'react-hot-toast'
import { kunFetchPost } from '~/utils/kunFetch'
import { checkSoftDuplicateFetch } from '~/hooks/useSoftDuplicateConfirmation'
import { useExternalDataRequest } from '~/hooks/useExternalDataRequest'
import type { BeforeExternalFetch } from '~/utils/softExternalIds'
import { FetchPreview } from '~/components/edit/components/FetchPreview'
import {
  applySteamOfficialUrlFallback,
  normalizeSteamIdInput,
  parseSteamIdInput,
  syncSteamOfficialUrl
} from '~/utils/externalIds'
import type { ClipboardEvent } from 'react'
import type {
  PatchFormDataSetter,
  PatchFormDataShape
} from '~/components/edit/types'
import type { SteamDetailsResponse } from '~/types/api/externalCompanyData'

type SteamPreview = SteamDetailsResponse

interface Props<T extends PatchFormDataShape> {
  errors?: string
  data: T
  setData: PatchFormDataSetter<T>
  excludeId?: number
  onExternalFetched?: (source: 'steam', id?: string) => void
  beforeExternalFetch?: BeforeExternalFetch
  fetchData?: (steamId: string) => Promise<SteamDetailsResponse | string>
  isReadOnly?: boolean
}

export const SteamInput = <T extends PatchFormDataShape>({
  errors,
  data,
  setData,
  excludeId,
  onExternalFetched,
  fetchData,
  beforeExternalFetch,
  isReadOnly = false
}: Props<T>) => {
  const [preview, setPreview] = useState<SteamPreview | null>(null)
  const beginRequest = useExternalDataRequest(data, excludeId)

  useEffect(() => {
    setPreview(null)
  }, [data.steamId])

  const setSteamId = (steamId: string) => {
    if (isReadOnly) return

    setData((current) => ({
      ...current,
      steamId,
      officialUrl: syncSteamOfficialUrl(
        current.officialUrl,
        current.steamId,
        steamId
      )
    }))
  }

  const handleFetch = async () => {
    if (isReadOnly) return
    let isCurrent = beginRequest()

    const rawInput = normalizeSteamIdInput(data.steamId)
    if (!rawInput) {
      toast.error('Steam ID 不可为空')
      return
    }

    if (!/^\d+$/.test(rawInput)) {
      toast.error('Steam ID 必须为纯数字')
      return
    }

    const nextIds = { ...data, steamId: rawInput }
    if (data.steamId !== rawInput) {
      setData((current) => ({ ...current, steamId: rawInput }))
      isCurrent = beginRequest(nextIds)
    }
    if (
      !(await (beforeExternalFetch
        ? beforeExternalFetch(nextIds, {
            field: 'steamId',
            actionLabel: '获取 Steam 数据'
          })
        : checkSoftDuplicateFetch(
            nextIds,
            { field: 'steamId', actionLabel: '获取 Steam 数据' },
            excludeId
          ))) ||
      !isCurrent()
    )
      return

    try {
      toast('正在从 Steam 获取数据...')
      const result = fetchData
        ? await fetchData(rawInput)
        : await kunFetchPost<KunResponse<SteamPreview>>('/edit/steam', {
            steamId: rawInput
          })

      if (!isCurrent()) return
      if (typeof result === 'string') {
        toast.error(result)
        return
      }

      if (!result?.name) {
        toast.error('未找到对应的 Steam 游戏')
        return
      }

      setPreview(result)

      const extraAliases = [
        result.aliases.japanese,
        result.aliases.english,
        result.aliases.tchinese
      ]
        .map((alias) => alias?.trim())
        .filter((alias): alias is string => !!alias)
      setData((current) => ({
        ...current,
        steamId: rawInput,
        officialUrl: applySteamOfficialUrlFallback(
          current.officialUrl,
          rawInput
        ),
        alias: [...new Set([...current.alias, ...extraAliases])].filter(
          (alias) => alias !== current.name
        ),
        released: result.releaseDate || current.released,
        steamTags: result.tags,
        steamDevelopers: result.developers.map((developer) => developer.name),
        steamAliases: extraAliases
      }))
      onExternalFetched?.('steam', rawInput)

      toast.success(`确认: ${result.name}`)
    } catch {
      if (!isCurrent()) return
      setPreview(null)
      toast.error('Steam API 请求失败, 请稍后重试')
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (isReadOnly) return

    const id = parseSteamIdInput(event.clipboardData.getData('text'))
    if (!id) {
      return
    }

    event.preventDefault()
    setSteamId(id)
  }

  const aliasChips = preview
    ? [
        preview.aliases.japanese,
        preview.aliases.english,
        preview.aliases.tchinese
      ].filter((alias): alias is string => !!alias?.trim())
    : []

  return (
    <div className="w-full space-y-2">
      <h2 className="text-xl">Steam ID (可选)</h2>
      <Input
        variant="underlined"
        labelPlacement="outside"
        placeholder="请输入 Steam App ID, 例如 3655150"
        value={data.steamId}
        isReadOnly={isReadOnly}
        onChange={(event) => setSteamId(event.target.value)}
        onPaste={isReadOnly ? undefined : handlePaste}
        isInvalid={!!errors}
        errorMessage={errors}
      />
      <div className="flex items-center gap-2 text-sm">
        {data.steamId && (
          <Button
            color="primary"
            size="sm"
            isDisabled={isReadOnly}
            onPress={handleFetch}
          >
            获取 Steam 数据
          </Button>
        )}
      </div>
      {preview && (
        <FetchPreview
          fields={[
            { label: '游戏名', value: preview.name },
            { label: '别名', value: aliasChips },
            { label: '标签', value: preview.tags },
            { label: '发售日期', value: preview.releaseDate },
            {
              label: '开发商',
              value: preview.developers.map((developer) => developer.name)
            }
          ]}
        />
      )}
    </div>
  )
}
