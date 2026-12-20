'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  ArrowRightLeft,
  ExternalLink,
  Loader2,
  Pencil,
  Trash2,
  X
} from 'lucide-react'

import { describePostSaveNotice } from '~/components/dashboard/inbox/ResourceEditForm'
import {
  SearchableListPage,
  UserAvatar,
  type ListColumn
} from '~/components/dashboard/page/SearchableListPage'
import {
  DashboardResourceEditDialog,
  type DashboardResourceEditTarget
} from '~/components/dashboard/resource/DashboardResourceEditDialog'
import { WorkspaceDiskKindBadge } from '~/components/dashboard/workspace/WorkspaceDiskKindBadge'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '~/components/dashboard/ui/alert-dialog'
import { Badge } from '~/components/dashboard/ui/badge'
import { Button } from '~/components/dashboard/ui/button'
import { LINK_HEALTH_LABELS } from '~/components/patch/resource/linkHealthDisplay'
import {
  formatBackupDate,
  readAuxiliaryClick,
  readPublicMirrorFacts
} from '~/components/patch/resource/publicMirrorFacts'
import { RESOURCE_STATUS_MAP } from '~/constants/admin'
import {
  RESOURCE_SECTION_MAP,
  SUPPORTED_LANGUAGE_MAP,
  SUPPORTED_PLATFORM_MAP,
  SUPPORTED_RESOURCE_LINK_MAP,
  SUPPORTED_TYPE_MAP
} from '~/constants/resource'
import { cn } from '~/lib/dashboard/utils'
import { kunFetchDelete, kunFetchPost } from '~/utils/kunFetch'
import { formatChinaDateTime } from '~/utils/fixedTimezoneDate'
import { resourceCardHref } from '~/utils/patch/resourceHref'
import { recognizeResourceDiskKind } from '~/utils/resourceDiskKind'
import {
  DashboardResourceMoveDialog,
  type DashboardResourceMoveTarget
} from './DashboardResourceMoveDialog'
import type {
  AdminResource,
  AdminResourceMoveCacheResult
} from '~/types/api/admin'
import {
  RESOURCE_LIST_CONFIG,
  ResourceFilterPanel,
  ResourceToolbar,
  resourceFilterChips,
  resourceSearchPlaceholder
} from './resourceFilters'
import type { PatchResourceHealthEditData } from '~/types/api/patch'

// The list route returns health-projected links in place of the plain ones.
type ResourceRow = Omit<AdminResource, 'links'> & PatchResourceHealthEditData

const STATUS_CLASS: Record<number, string> = {
  0: 'border-green-600/40 text-green-700 dark:text-green-400',
  1: 'border-red-600/40 text-red-700 dark:text-red-400',
  2: 'border-amber-600/40 text-amber-700 dark:text-amber-400'
}
const HEALTH_CLASS: Record<string, string> = {
  ok: '',
  suspect: 'border-amber-600/40 text-amber-700 dark:text-amber-400',
  disputed: 'border-amber-600/40 text-amber-700 dark:text-amber-400',
  broken: 'border-red-600/40 text-red-700 dark:text-red-400'
}

const frontHref = (row: ResourceRow) => resourceCardHref(row.uniqueId, row.id)

function StatusBadge({ status }: { status: number }) {
  return (
    <Badge variant="outline" className={cn(STATUS_CLASS[status])}>
      {RESOURCE_STATUS_MAP[status] ?? `状态 ${status}`}
    </Badge>
  )
}

const label = (map: Record<string, string>, values: string[]) =>
  values.map((value) => map[value] ?? value).join('、') || '—'

/** Deletes resources one at a time; the API removes one resource per call. */
function ResourceDeleteDialog({
  ids,
  label: buttonLabel,
  onDeleted
}: {
  ids: number[]
  label: string
  onDeleted: (count: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inflight = useRef(false)
  const idsKey = ids.join(',')
  const shownKey = useRef(idsKey)

  // A changed target closes the dialog so it never confirms another set.
  useEffect(() => {
    if (shownKey.current === idsKey) return
    shownKey.current = idsKey
    if (!inflight.current) {
      setOpen(false)
      setError(null)
    }
  }, [idsKey])

  const confirm = async () => {
    if (inflight.current || ids.length === 0) return
    const targets = [...ids]
    inflight.current = true
    setBusy(true)
    setError(null)
    let deleted = 0
    const failures: string[] = []
    for (const resourceId of targets) {
      try {
        const res = await kunFetchDelete<Record<string, unknown> | string>(
          '/admin/resource',
          { resourceId }
        )
        if (typeof res === 'string') failures.push(`#${resourceId}：${res}`)
        else deleted += 1
      } catch {
        failures.push(`#${resourceId}：网络错误，结果未知`)
      }
    }
    inflight.current = false
    setBusy(false)
    if (deleted > 0) toast.success(`已删除 ${deleted} 份资源`)
    if (failures.length > 0) {
      // Keep the dialog open with each failure so nothing is silently lost.
      setError(`${failures.length} 份未删除：${failures.join('；')}`)
      if (deleted > 0) onDeleted(deleted)
      return
    }
    setOpen(false)
    onDeleted(deleted)
  }

  const count = ids.length
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (inflight.current) return
        setOpen(next)
        if (!next) setError(null)
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={count === 0}>
          <Trash2 />
          {buttonLabel}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {count === 1 ? '删除资源' : `删除 ${count} 份资源`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {count === 1
              ? `即将删除资源 #${ids[0]}。`
              : `即将逐个删除已选择的 ${count} 份资源。`}
            资源的全部下载链接、对象存储里的文件和相关失效报告会一并处理，操作不可撤销。
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm break-words text-destructive"
          >
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={confirm}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? '删除中…' : '删除'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const buildColumns = (
  onEdit: (row: ResourceRow, trigger: HTMLButtonElement) => void,
  onMove: (row: ResourceRow, trigger: HTMLButtonElement) => void
): ListColumn<ResourceRow>[] => [
  {
    key: 'name',
    header: '资源',
    grow: true,
    cell: (row) => (
      <span className="block min-w-0">
        <span className="line-clamp-1 font-medium break-words">
          {row.name || '未命名资源'}
        </span>
        <span className="line-clamp-1 text-xs text-muted-foreground">
          {row.patchName}
        </span>
      </span>
    )
  },
  {
    key: 'status',
    header: '状态',
    cell: (row) => <StatusBadge status={row.status} />
  },
  {
    key: 'section',
    header: '分区',
    minWidth: 560,
    cell: (row) => RESOURCE_SECTION_MAP[row.section] ?? row.section
  },
  {
    key: 'publisher',
    header: '发布者',
    minWidth: 480,
    cell: (row) => (
      <span className="flex items-center gap-2">
        <UserAvatar user={row.user} />
        <span className="max-w-28 truncate">{row.user.name}</span>
      </span>
    )
  },
  {
    key: 'type',
    header: '类型',
    minWidth: 980,
    cell: (row) => (
      <span className="block max-w-40 truncate text-muted-foreground">
        {label(SUPPORTED_TYPE_MAP, row.type)}
      </span>
    )
  },
  {
    key: 'links',
    header: '链接',
    minWidth: 800,
    cell: (row) => (
      <span className="flex flex-wrap gap-1">
        {row.links.map((link) => (
          <WorkspaceDiskKindBadge
            key={link.id}
            kind={recognizeResourceDiskKind(link.content, link.storage)}
          />
        ))}
      </span>
    )
  },
  {
    key: 'download',
    header: '获取次数',
    minWidth: 900,
    align: 'right',
    cell: (row) => row.download
  },
  {
    key: 'created',
    header: '发布时间',
    cell: (row) => (
      <span className="text-muted-foreground tabular-nums">
        {formatChinaDateTime(row.created)}
      </span>
    )
  },
  {
    key: 'actions',
    header: '操作',
    align: 'right',
    cell: (row) => (
      <div className="flex justify-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`编辑资源 #${row.id}`}
          onClick={(event) => {
            event.stopPropagation()
            onEdit(row, event.currentTarget)
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Pencil aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`移动资源 #${row.id}`}
          title="移动资源"
          onClick={(event) => {
            event.stopPropagation()
            onMove(row, event.currentTarget)
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <ArrowRightLeft aria-hidden />
        </Button>
      </div>
    )
  }
]

function ResourceDetail({
  resource,
  onMove,
  onEdit,
  onDeleted
}: {
  resource: ResourceRow
  onMove: (row: ResourceRow, trigger: HTMLButtonElement) => void
  onEdit: (row: ResourceRow, trigger: HTMLButtonElement) => void
  onDeleted: (count: number) => void
}) {
  const facts = readPublicMirrorFacts(resource)
  const leftAt = facts.publisherLeftAt
    ? formatBackupDate(facts.publisherLeftAt)
    : null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-base font-semibold break-words">
          {resource.name || '未命名资源'}
        </h4>
        <StatusBadge status={resource.status} />
      </div>
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        <dt className="text-muted-foreground">所属游戏</dt>
        <dd className="min-w-0 break-words">{resource.patchName}</dd>
        <dt className="text-muted-foreground">发布者</dt>
        <dd className="flex min-w-0 items-center gap-2">
          <UserAvatar user={resource.user} />
          <Link
            href={`/user/${resource.user.id}`}
            prefetch={false}
            className="truncate underline-offset-4 hover:underline"
          >
            {resource.user.name}
          </Link>
        </dd>
        <dt className="text-muted-foreground">分区</dt>
        <dd>{RESOURCE_SECTION_MAP[resource.section] ?? resource.section}</dd>
        <dt className="text-muted-foreground">类型</dt>
        <dd>{label(SUPPORTED_TYPE_MAP, resource.type)}</dd>
        <dt className="text-muted-foreground">语言</dt>
        <dd>{label(SUPPORTED_LANGUAGE_MAP, resource.language)}</dd>
        <dt className="text-muted-foreground">平台</dt>
        <dd>{label(SUPPORTED_PLATFORM_MAP, resource.platform)}</dd>
        <dt className="text-muted-foreground">获取次数</dt>
        <dd className="tabular-nums">{resource.download}</dd>
        {facts.staffMaintained ? (
          <>
            <dt className="text-muted-foreground">维护</dt>
            <dd>{leftAt ? `站方维护 · ${leftAt}` : '站方维护'}</dd>
          </>
        ) : null}
        {facts.hasStaffBackup ? (
          <>
            <dt className="text-muted-foreground">备份</dt>
            <dd>
              站方已备份
              {facts.backupDates[0] ? ` · ${facts.backupDates[0]}` : ''}
            </dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">发布时间</dt>
        <dd className="tabular-nums">
          {formatChinaDateTime(resource.created)}
        </dd>
        <dt className="text-muted-foreground">资源 ID</dt>
        <dd className="tabular-nums">#{resource.id}</dd>
      </dl>
      {resource.note && (
        <div>
          <h5 className="mb-1 text-xs text-muted-foreground">备注</h5>
          <p className="max-w-[40em] text-sm leading-6 break-words whitespace-pre-wrap">
            {resource.note}
          </p>
        </div>
      )}
      <div>
        <h5 className="mb-2 text-xs text-muted-foreground">
          下载链接（{resource.links.length}）
        </h5>
        <ul className="flex flex-col gap-2">
          {resource.links.map((link) => {
            const auxiliaryClick = readAuxiliaryClick(link)
            const backupDate =
              link.storage === 'touchgal' && link.backedUpAt
                ? formatBackupDate(link.backedUpAt)
                : null
            return (
              <li key={link.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <WorkspaceDiskKindBadge
                    kind={recognizeResourceDiskKind(link.content, link.storage)}
                  />
                  {link.storage === 'touchgal' ? (
                    <Badge variant="outline">
                      站方备份{backupDate ? ` ${backupDate}` : ''}
                    </Badge>
                  ) : null}
                  <span className="text-xs text-muted-foreground">
                    {SUPPORTED_RESOURCE_LINK_MAP[link.storage] ?? link.storage}
                    {link.size ? ` · ${link.size}` : ''}
                    {auxiliaryClick !== null
                      ? ` · 辅助点击 ${auxiliaryClick}`
                      : ''}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn('ml-auto', HEALTH_CLASS[link.health])}
                  >
                    {LINK_HEALTH_LABELS[link.health] ?? link.health}
                  </Badge>
                </div>
                <p className="mt-2 font-mono text-xs break-all">
                  {link.content}
                </p>
                {(link.code || link.password) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {link.code && `提取码 ${link.code}`}
                    {link.code && link.password && ' · '}
                    {link.password && `解压码 ${link.password}`}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={(event) => onEdit(resource, event.currentTarget)}
        >
          <Pencil />
          编辑
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={(event) => onMove(resource, event.currentTarget)}
        >
          <ArrowRightLeft aria-hidden />
          移动资源
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a href={frontHref(resource)} target="_blank" rel="noreferrer">
            <ExternalLink />
            在前台查看
          </a>
        </Button>
        <ResourceDeleteDialog
          ids={[resource.id]}
          label="删除"
          onDeleted={onDeleted}
        />
      </div>
    </div>
  )
}

export function DashboardResources({
  reviewer
}: {
  reviewer: { id: number; role: number }
}) {
  const [editTarget, setEditTarget] =
    useState<DashboardResourceEditTarget | null>(null)
  const [editTrigger, setEditTrigger] = useState<HTMLElement | null>(null)
  const [refreshSignal, setRefreshSignal] = useState(0)
  const [move, setMove] = useState<{
    target: DashboardResourceMoveTarget
    trigger: HTMLButtonElement
    refresh: () => void
    clearSelection?: () => void
  } | null>(null)
  const [refreshingToken, setRefreshingToken] = useState<string | null>(null)
  const refreshingRef = useRef<string | null>(null)
  const [postSaveNotice, setPostSaveNotice] = useState<{
    resourceId?: number
    cacheReplayToken?: string | null
    message: string
  } | null>(null)

  const openEdit = useCallback(
    (row: ResourceRow, trigger: HTMLButtonElement) => {
      setPostSaveNotice(null)
      setEditTrigger(trigger)
      setEditTarget({
        id: row.id,
        name: row.name,
        patchName: row.patchName,
        status: row.status
      })
    },
    []
  )

  const openMove = useCallback(
    (row: ResourceRow, trigger: HTMLButtonElement) => {
      setMove({
        target: { mode: 'single', resourceId: row.id },
        trigger,
        refresh: () => setRefreshSignal((value) => value + 1)
      })
    },
    []
  )
  const columns = useMemo(
    () => buildColumns(openEdit, openMove),
    [openEdit, openMove]
  )

  const replayCache = async () => {
    const token = postSaveNotice?.cacheReplayToken
    if (!token || refreshingRef.current === token) return
    refreshingRef.current = token
    setRefreshingToken(token)
    try {
      const res = await kunFetchPost<AdminResourceMoveCacheResult | string>(
        '/admin/resource/move',
        { action: 'refresh_cache', cacheReplayToken: token }
      )
      if (refreshingRef.current !== token) return
      if (typeof res === 'string' || res?.cacheRefreshed !== true) {
        toast.error(
          typeof res === 'string' ? res : '缓存刷新尚未确认，请稍后重试'
        )
        return
      }
      setPostSaveNotice((current) =>
        current?.cacheReplayToken === token ? null : current
      )
      toast.success('缓存刷新已确认完成')
    } catch {
      if (refreshingRef.current === token)
        toast.error('缓存刷新尚未确认，请稍后重试')
    } finally {
      if (refreshingRef.current === token) {
        refreshingRef.current = null
        setRefreshingToken(null)
      }
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {postSaveNotice ? (
        <div className="shrink-0 px-4 pt-4 md:px-6 md:pt-5">
          <div
            role="status"
            className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
          >
            <p className="min-w-0 break-words">
              {postSaveNotice.resourceId
                ? `资源 #${postSaveNotice.resourceId}：`
                : ''}
              {postSaveNotice.message}
            </p>
            {postSaveNotice.cacheReplayToken && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={refreshingToken === postSaveNotice.cacheReplayToken}
                onClick={replayCache}
              >
                {refreshingToken === postSaveNotice.cacheReplayToken && (
                  <Loader2 aria-hidden className="animate-spin" />
                )}
                仅刷新缓存
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="关闭提示"
              onClick={() => setPostSaveNotice(null)}
            >
              <X />
            </Button>
          </div>
        </div>
      ) : null}
      <SearchableListPage<ResourceRow>
        config={RESOURCE_LIST_CONFIG}
        title="下载资源"
        noun="资源"
        contentLabel="关键词"
        searchPlaceholder={resourceSearchPlaceholder}
        searchByUser={false}
        columns={columns}
        toolbar={ResourceToolbar}
        filterPanel={ResourceFilterPanel}
        filterChips={resourceFilterChips}
        refreshSignal={refreshSignal}
        card={(row) => ({
          text: row.name || '未命名资源',
          meta: `${RESOURCE_STATUS_MAP[row.status] ?? row.status} · ${row.patchName} · ${row.user.name}`,
          action: (
            <div className="flex gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`编辑资源 #${row.id}`}
                onClick={(event) => openEdit(row, event.currentTarget)}
              >
                <Pencil />
                编辑
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`移动资源 #${row.id}`}
                onClick={(event) => {
                  event.stopPropagation()
                  openMove(row, event.currentTarget)
                }}
              >
                <ArrowRightLeft aria-hidden />
                移动资源
              </Button>
            </div>
          )
        })}
        detail={(row, actions) => (
          <ResourceDetail
            resource={row}
            onEdit={openEdit}
            onMove={openMove}
            onDeleted={actions.onDeleted}
          />
        )}
        batchActions={({ rows, ids, clearSelection, refresh }) =>
          ids.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!ids.length || rows.length !== ids.length}
              onClick={(event) => {
                if (rows.length > 50) {
                  toast.error('每次最多移动 50 份资源，请分批操作')
                  return
                }
                const target: DashboardResourceMoveTarget = {
                  mode: 'batch',
                  rows: rows.map((row) => ({
                    id: row.id,
                    patchId: row.patchId,
                    patchName: row.patchName,
                    uniqueId: row.uniqueId,
                    status: row.status,
                    updated: row.updated,
                    patchContentLimit: row.patchContentLimit
                  }))
                }
                setMove({
                  target,
                  trigger: event.currentTarget,
                  clearSelection,
                  refresh
                })
              }}
            >
              <ArrowRightLeft aria-hidden />
              批量移动
            </Button>
          )
        }
        batchDelete={({ ids, onDeleted }) => (
          <ResourceDeleteDialog
            ids={ids}
            label="批量删除"
            onDeleted={onDeleted}
          />
        )}
      />
      {move && (
        <DashboardResourceMoveDialog
          target={move.target}
          triggerElement={move.trigger}
          onClose={() => setMove(null)}
          onResult={(response) => {
            move.clearSelection?.()
            move.refresh()
            if (response.cacheRefreshed === false) {
              refreshingRef.current = null
              setRefreshingToken(null)
              setPostSaveNotice({
                message: '资源已成功移动，公开缓存尚未全部确认刷新',
                cacheReplayToken: response.cacheReplayToken
              })
            }
          }}
        />
      )}
      <DashboardResourceEditDialog
        target={editTarget}
        reviewer={reviewer}
        triggerElement={editTrigger}
        onClose={() => setEditTarget(null)}
        onSaved={(response, target) => {
          setEditTarget(null)
          const notice = describePostSaveNotice(response)
          setPostSaveNotice(
            notice ? { resourceId: target.id, message: notice } : null
          )
          setRefreshSignal((value) => value + 1)
        }}
      />
    </div>
  )
}
