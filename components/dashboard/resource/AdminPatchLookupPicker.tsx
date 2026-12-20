'use client'

import Image from 'next/image'
import { useEffect, useId, useRef, useState } from 'react'
import { ImageOff, Loader2 } from 'lucide-react'
import { Badge } from '~/components/dashboard/ui/badge'
import { Button } from '~/components/dashboard/ui/button'
import { Checkbox } from '~/components/dashboard/ui/checkbox'
import { Input } from '~/components/dashboard/ui/input'
import { Label } from '~/components/dashboard/ui/label'
import type {
  AdminPatchLookupItem,
  AdminPatchLookupResponse
} from '~/types/api/admin'
import { kunFetchGet } from '~/utils/kunFetch'
import { sanitizePatchLookupQueryForRequest } from '~/utils/patch/parsePatchLookupInput'

export function PatchRatingBadge({ rating }: { rating: string }) {
  return rating === 'nsfw' ? (
    <Badge variant="destructive">成人向 NSFW</Badge>
  ) : (
    <Badge variant="secondary">全年龄</Badge>
  )
}

export function PatchLookupSummary({ patch }: { patch: AdminPatchLookupItem }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2 text-left whitespace-normal">
      <span className="relative flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
        {patch.banner && !failed ? (
          <Image
            src={patch.banner}
            fill
            sizes="64px"
            unoptimized
            alt=""
            className="object-cover"
            onError={() => setFailed(true)}
          />
        ) : (
          <ImageOff aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        <span className="block text-sm font-medium">{patch.name}</span>
        {patch.matchedAlias && (
          <span className="block text-xs text-muted-foreground">
            别名：{patch.matchedAlias}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <PatchRatingBadge rating={patch.contentLimit} />
          <span className="font-mono">{patch.uniqueId}</span>
          <span>#{patch.id}</span>
          <span>资源 {patch.resourceCount}</span>
          <span>
            发售日{' '}
            {patch.released && patch.released !== 'unknown'
              ? patch.released
              : '未知'}
          </span>
        </span>
      </span>
    </span>
  )
}

export function MoveRatingConfirmation({
  id,
  targetRating,
  fromAdult,
  checked,
  onChange,
  disabled
}: {
  id: string
  targetRating: string
  fromAdult: boolean
  checked: boolean
  onChange: (checked: boolean) => void
  disabled: boolean
}) {
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
      <p className="text-amber-900 dark:text-amber-200">
        {targetRating === 'nsfw'
          ? '全年龄 → 成人向。公开资源将仅对允许查看成人内容的用户可见。'
          : fromAdult
            ? '成人向 → 全年龄。公开资源将对全年龄用户可见，请确认内容适合公开展示。'
            : '原条目和目标条目的分级设置不同，请核对公开受众。'}
        已复制的外部下载地址无法撤回。
      </p>
      <div className="flex items-start gap-2">
        <Checkbox
          className="mt-0.5"
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onChange(value === true)}
        />
        <Label htmlFor={id} className="leading-5">
          我已知晓跨内容分级移动的可见范围变化并确认移动
        </Label>
      </div>
    </div>
  )
}

export interface AdminPatchLookupPickerProps {
  id?: string
  disabled?: boolean
  excludePatchId?: number
  selected?: AdminPatchLookupItem | null
  onPick: (item: AdminPatchLookupItem) => void
  onClear?: () => void
  onSearchChange?: () => void
}

export function AdminPatchLookupPicker({
  id,
  disabled,
  excludePatchId,
  selected,
  onPick,
  onClear,
  onSearchChange
}: AdminPatchLookupPickerProps) {
  const inputId = useId()
  const [raw, setRaw] = useState('')
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [response, setResponse] = useState<AdminPatchLookupResponse | null>(
    null
  )
  const [retry, setRetry] = useState(0)
  const requestSeqRef = useRef(0)
  const query = selected ? '' : sanitizePatchLookupQueryForRequest(raw)
  useEffect(() => {
    const seq = ++requestSeqRef.current
    setResponse(null)
    setError('')
    setSearching(Boolean(query))
    if (!query) return
    const timer = setTimeout(async () => {
      try {
        const result = await kunFetchGet<AdminPatchLookupResponse | string>(
          '/admin/patch/lookup',
          {
            q: query,
            limit: 8,
            ...(excludePatchId !== undefined ? { excludePatchId } : {})
          }
        )
        if (seq !== requestSeqRef.current) return
        if (typeof result === 'string')
          setError(result || '搜索失败，请稍后重试')
        else if (!Array.isArray(result?.items)) setError('搜索失败，请稍后重试')
        else setResponse(result)
      } catch {
        if (seq === requestSeqRef.current) setError('搜索失败，请稍后重试')
      } finally {
        if (seq === requestSeqRef.current) setSearching(false)
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      requestSeqRef.current++
    }
  }, [query, excludePatchId, retry])
  if (selected)
    return (
      <div className="min-w-0 space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">已选目标条目</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={onClear}
          >
            更换
          </Button>
        </div>
        <PatchLookupSummary key={selected.id} patch={selected} />
      </div>
    )
  const options =
    response?.items.filter((item) => item.id !== excludePatchId) ?? []
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id ?? inputId}>搜索目标条目</Label>
      <div className="relative">
        <Input
          id={id ?? inputId}
          autoComplete="off"
          className="min-w-0 pr-8"
          disabled={disabled}
          value={raw}
          placeholder="输入游戏标题、8 位条目 slug、#ID 或粘贴条目链接"
          onChange={(event) => {
            setRaw(event.target.value)
            onSearchChange?.()
          }}
        />
        {searching && (
          <Loader2
            aria-hidden
            className="absolute top-1/2 right-2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          />
        )}
      </div>
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => setRetry((value) => value + 1)}
          >
            重试
          </Button>
        </div>
      )}
      {response && (response.hint || !options.length) && (
        <p role="status" className="text-sm text-muted-foreground">
          {response.hint || '没有找到匹配的游戏条目'}
        </p>
      )}
      {options.length > 0 && (
        <ul
          aria-label="搜索结果"
          className="max-h-64 min-w-0 divide-y overflow-y-auto rounded-lg border"
        >
          {options.map((patch) => (
            <li key={patch.id}>
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full min-w-0 justify-start px-2 py-2"
                disabled={disabled}
                onClick={() => {
                  setRaw('')
                  onPick(patch)
                }}
              >
                <PatchLookupSummary patch={patch} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
