'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowRightLeft, Loader2 } from 'lucide-react'
import { Badge } from '~/components/dashboard/ui/badge'
import { Button } from '~/components/dashboard/ui/button'
import { Checkbox } from '~/components/dashboard/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '~/components/dashboard/ui/dialog'
import { Label } from '~/components/dashboard/ui/label'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '~/components/dashboard/ui/select'
import {
  RESOURCE_STATUS_MAP,
  RESOURCE_MOVE_REASONS,
  RESOURCE_MOVE_REASON_MAP,
  type ResourceMoveReason
} from '~/constants/admin'
import type {
  AdminPatchLookupItem,
  AdminResource,
  AdminResourceMovePreflightResponse,
  AdminResourceMoveResponse,
  AdminResourceMoveResult
} from '~/types/api/admin'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import {
  AdminPatchLookupPicker,
  MoveRatingConfirmation,
  PatchRatingBadge
} from './AdminPatchLookupPicker'

type MoveRow = Pick<
  AdminResource,
  | 'id'
  | 'status'
  | 'updated'
  | 'patchId'
  | 'patchName'
  | 'uniqueId'
  | 'patchContentLimit'
>
export type DashboardResourceMoveTarget =
  | { mode: 'single'; resourceId: number }
  | { mode: 'batch'; rows: MoveRow[] }
interface Props {
  target: DashboardResourceMoveTarget
  triggerElement: HTMLButtonElement
  onClose: () => void
  onResult: (response: AdminResourceMoveResponse) => void
}

const statuses = {
  moved: '已移动',
  skipped: '已跳过',
  failed: '失败',
  not_started: '未执行'
}
const unknownMessage =
  '网络异常，移动结果未确认。请先关闭或刷新列表核对实时归属与管理日志，切勿盲目重复提交。'

function ResultList({ results }: { results: AdminResourceMoveResult[] }) {
  return (
    <div className="space-y-3">
      <div role="status" className="flex flex-wrap gap-2">
        {Object.entries(statuses).map(([status, label]) => (
          <Badge
            key={status}
            variant={status === 'failed' ? 'destructive' : 'secondary'}
          >
            {label} {results.filter((item) => item.status === status).length}
          </Badge>
        ))}
      </div>
      <ul className="divide-y text-sm" aria-label="逐条移动结果">
        {results.map((item) => (
          <li key={item.resourceId} className="flex items-start gap-2 py-2">
            <span className="shrink-0 font-medium">#{item.resourceId}</span>
            <span className="shrink-0">{statuses[item.status]}</span>
            <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
              {item.message}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function BatchSummary({ rows }: { rows: MoveRow[] }) {
  const sources = new Map<number, { row: MoveRow; count: number }>()
  for (const row of rows) {
    const source = sources.get(row.patchId)
    if (source) source.count++
    else sources.set(row.patchId, { row, count: 1 })
  }
  return (
    <div className="space-y-2">
      <p className="font-medium">已选 {rows.length} 份资源</p>
      <ul
        aria-label="原条目分布"
        className="max-h-36 divide-y overflow-y-auto rounded-md border"
      >
        {[...sources.values()].map(({ row, count }) => (
          <li
            key={row.patchId}
            className="flex flex-wrap items-center gap-2 px-3 py-2"
          >
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {row.patchName}{' '}
              <span className="text-muted-foreground">#{row.patchId}</span>
            </span>
            <PatchRatingBadge rating={row.patchContentLimit ?? ''} />
            <span>{count} 份</span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        批量移动不自动结案。已在目标条目的资源将跳过，同批发给同一作者的未读通知会自动合并。
      </p>
    </div>
  )
}

function MoveSession({ target, triggerElement, onClose, onResult }: Props) {
  const [snapshot] = useState(target)
  const resourceId = snapshot.mode === 'single' ? snapshot.resourceId : null
  const [preflight, setPreflight] =
    useState<AdminResourceMovePreflightResponse | null>(null)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<AdminPatchLookupItem | null>(null)
  const [reason, setReason] = useState<ResourceMoveReason>('wrong_patch')
  const [confirmed, setConfirmed] = useState(false)
  const [closeCase, setCloseCase] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [results, setResults] = useState<AdminResourceMoveResult[] | null>(null)
  const inflight = useRef(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    if (resourceId === null) return
    let current = true
    setLoadError('')
    kunFetchGet<AdminResourceMovePreflightResponse | string>(
      '/admin/resource/move',
      { resourceId }
    )
      .then((response) => {
        if (!current) return
        if (typeof response === 'string')
          setLoadError(response || '资源预检失败')
        else if (
          response?.resource?.id !== resourceId ||
          !Array.isArray(response.unresolvedWrongPatchCases)
        )
          setLoadError('资源信息不匹配，请刷新后重试')
        else setPreflight(response)
      })
      .catch(() => {
        if (current) setLoadError('资源预检失败，请稍后重试')
      })
    return () => {
      current = false
    }
  }, [resourceId, retry])

  const source = preflight?.resource
  const related = preflight?.unresolvedWrongPatchCases[0]
  const rows: MoveRow[] =
    snapshot.mode === 'batch'
      ? snapshot.rows
      : source
        ? [
            {
              ...source,
              updated: source.updatedAt,
              uniqueId: source.patchUniqueId
            }
          ]
        : []
  const tooMany = rows.length > 50
  const incomplete = rows.some(
    (row) => !row.updated || typeof row.patchContentLimit !== 'string'
  )
  const sourceId = rows.every((row) => row.patchId === rows[0]?.patchId)
    ? rows[0]?.patchId
    : undefined
  const moving = rows.filter((row) => row.patchId !== selected?.id)
  const skipCount = rows.length - moving.length
  const crossRating =
    selected &&
    moving.some((row) => row.patchContentLimit !== selected.contentLimit)
  const locked = submitting || unknown
  const canSubmit =
    selected &&
    moving.length > 0 &&
    !incomplete &&
    !tooMany &&
    (!crossRating || confirmed) &&
    !locked
  const choose = (item: AdminPatchLookupItem | null) => {
    setSelected(item)
    setConfirmed(false)
    setError('')
  }
  const submit = async () => {
    if (!canSubmit || !selected || inflight.current || results) return
    inflight.current = true
    setSubmitting(true)
    setError('')
    const items = rows.map((row) => ({
      resourceId: row.id,
      expectedFromPatchId: row.patchId,
      expectedStatus: row.status,
      expectedUpdatedAt: row.updated,
      expectedFromContentLimit: row.patchContentLimit
    }))
    let response: AdminResourceMoveResponse | string
    try {
      response = await kunFetchPost<AdminResourceMoveResponse | string>(
        '/admin/resource/move',
        {
          items,
          targetPatchId: selected.id,
          expectedTargetContentLimit: selected.contentLimit,
          crossRatingConfirmed: confirmed,
          reason,
          ...(related && closeCase
            ? {
                closeWrongPatchCase: {
                  caseId: related.id,
                  expectedRevision: related.revision
                }
              }
            : {})
        }
      )
      if (typeof response === 'string') {
        if (active.current) setError(response || '移动失败，请刷新核对资源状态')
        return
      }
      const resultRows = response?.results
      if (
        typeof response?.cacheRefreshed !== 'boolean' ||
        !Array.isArray(resultRows) ||
        resultRows.length !== items.length ||
        items.some(
          (item) =>
            !resultRows.some(
              (row) =>
                row.resourceId === item.resourceId &&
                Object.hasOwn(statuses, row.status)
            )
        )
      )
        throw new Error('Incomplete move results')
    } catch {
      if (active.current) setUnknown(true)
      return
    } finally {
      inflight.current = false
      if (active.current) setSubmitting(false)
    }
    if (!active.current) return
    onResult(response)
    if (
      response.results.some(
        (row) => row.status === 'failed' || row.status === 'not_started'
      )
    ) {
      setResults(response.results)
      return
    }
    const moved = response.results.filter(
      (row) => row.status === 'moved'
    ).length
    toast.success(
      source
        ? '资源已成功移动'
        : `已移动 ${moved} 份资源（跳过 ${rows.length - moved} 份）`
    )
    onClose()
  }
  const close = () => {
    if (!inflight.current) onClose()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className="flex max-h-[90dvh] min-w-0 flex-col gap-4 overflow-hidden p-4 sm:max-w-xl sm:p-6"
        showCloseButton={!submitting}
        onEscapeKeyDown={(event) => {
          event.preventDefault()
          event.stopPropagation()
          close()
        }}
        onInteractOutside={(event) => {
          const target = event.detail.originalEvent.target
          if (
            inflight.current ||
            (target instanceof HTMLElement &&
              target.closest('[data-slot="select-content"]'))
          )
            event.preventDefault()
        }}
        onCloseAutoFocus={(event) => {
          if (triggerElement.isConnected && !triggerElement.disabled) {
            event.preventDefault()
            triggerElement.focus()
          }
        }}
      >
        <DialogHeader className="shrink-0 pr-7 text-left">
          <DialogTitle>
            {results
              ? '移动结果'
              : resourceId !== null
                ? '移动资源'
                : '批量移动资源'}
          </DialogTitle>
          <DialogDescription>
            {results
              ? '请核对每份资源的处理结果。'
              : '移动后资源保持原状态，已有下载授权继续有效。'}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 min-w-0 space-y-4 overflow-y-auto overscroll-contain px-1 py-1 text-sm">
          {results ? (
            <ResultList results={results} />
          ) : loadError ? (
            <div role="alert" className="space-y-2">
              <p className="text-destructive">{loadError}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRetry((value) => value + 1)}
              >
                重试
              </Button>
            </div>
          ) : tooMany ? (
            <p role="alert">每次最多移动 50 份资源，请分批操作。</p>
          ) : incomplete ? (
            <p role="alert">资源版本或分级信息不完整，请刷新列表后重试。</p>
          ) : !rows.length ? (
            <p role="status" className="flex items-center gap-2">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              正在读取资源信息…
            </p>
          ) : (
            <>
              {source ? (
                <div className="space-y-2 rounded-lg border bg-muted/30 p-3 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      资源 #{source.id} · {source.name || '未命名资源'}
                    </span>
                    <Badge variant="outline">
                      {RESOURCE_STATUS_MAP[source.status]}
                    </Badge>
                  </div>
                  <p>当前条目：{source.patchName}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-mono">{source.patchUniqueId}</span>#
                    {source.patchId}
                    <PatchRatingBadge rating={source.patchContentLimit} />
                  </div>
                </div>
              ) : (
                <BatchSummary rows={rows} />
              )}
              {related && (
                <div className="space-y-2">
                  <p>
                    未结的「资源发错游戏」事项：
                    {preflight?.unresolvedWrongPatchCases
                      .map((row) => `#${row.id}`)
                      .join('、')}
                  </p>
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id="move-close-case"
                      className="mt-0.5"
                      checked={closeCase}
                      disabled={locked}
                      onCheckedChange={(value) => setCloseCase(value === true)}
                    />
                    <Label htmlFor="move-close-case" className="leading-5">
                      同时将事项 #{related.id} 标记为「已移动」并结案
                    </Label>
                  </div>
                </div>
              )}
              {preflight && preflight.linkedHelpPostCount > 0 && (
                <p className="text-muted-foreground">
                  预检时有 {preflight.linkedHelpPostCount}{' '}
                  条原条目求助帖附带引用了该资源。移动后帖子仍留在原条目，仅自动解除对该资源卡的引用。
                </p>
              )}
              <AdminPatchLookupPicker
                selected={selected}
                excludePatchId={sourceId}
                onPick={choose}
                onClear={() => choose(null)}
                disabled={locked}
              />
              {skipCount > 0 && (
                <p role="status">
                  其中 {skipCount} 份已在目标条目中，执行时将跳过。
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="move-reason">移动原因</Label>
                <Select
                  value={reason}
                  disabled={locked}
                  onValueChange={(value) =>
                    setReason(value as ResourceMoveReason)
                  }
                >
                  <SelectTrigger id="move-reason" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RESOURCE_MOVE_REASONS.map((key) => (
                      <SelectItem key={key} value={key}>
                        {RESOURCE_MOVE_REASON_MAP[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {crossRating && selected && (
                <MoveRatingConfirmation
                  id="move-rating"
                  targetRating={selected.contentLimit}
                  fromAdult={moving.some(
                    (row) => row.patchContentLimit === 'nsfw'
                  )}
                  checked={confirmed}
                  disabled={locked}
                  onChange={setConfirmed}
                />
              )}
            </>
          )}
        </div>
        {(unknown || error) && (
          <p
            role="alert"
            className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]"
          >
            {unknown ? unknownMessage : error}
          </p>
        )}
        <DialogFooter className="shrink-0">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={close}
          >
            {results || unknown ? '关闭' : '取消'}
          </Button>
          {!results && !unknown && (
            <Button type="button" disabled={!canSubmit} onClick={submit}>
              {submitting ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <ArrowRightLeft aria-hidden />
              )}
              {submitting
                ? '移动中…'
                : resourceId !== null
                  ? '确认移动'
                  : `确认移动 ${moving.length} 份资源`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DashboardResourceMoveDialog(props: Props) {
  const { target } = props
  const key =
    target.mode === 'single'
      ? `single:${target.resourceId}`
      : `batch:${target.rows
          .map((row) => row.id)
          .sort((a, b) => a - b)
          .join(',')}`
  return <MoveSession key={key} {...props} />
}
