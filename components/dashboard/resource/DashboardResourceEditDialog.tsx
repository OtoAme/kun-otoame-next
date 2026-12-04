'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'

import {
  ResourceEditForm,
  type ResourceEditFormState
} from '~/components/dashboard/inbox/ResourceEditForm'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '~/components/dashboard/ui/alert-dialog'
import { Badge } from '~/components/dashboard/ui/badge'
import { Button } from '~/components/dashboard/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '~/components/dashboard/ui/dialog'
import { Skeleton } from '~/components/dashboard/ui/skeleton'
import { captureResourceEditContext } from '~/components/patch/resource/accessResourceLinksForEdit'
import { readPublicMirrorFacts } from '~/components/patch/resource/publicMirrorFacts'
import { RESOURCE_STATUS_MAP } from '~/constants/admin'
import { cn } from '~/lib/dashboard/utils'
import { kunFetchGet } from '~/utils/kunFetch'
import type { AdminResource } from '~/types/api/admin'
import type { PatchResourceStableUpdateResponse } from '~/types/api/patch'

export interface DashboardResourceEditTarget {
  id: number
  name: string
  patchName: string
  status: number
}

const STATUS_CLASS: Record<number, string> = {
  0: 'border-green-600/40 text-green-700 dark:text-green-400',
  1: 'border-red-600/40 text-red-700 dark:text-red-400',
  2: 'border-amber-600/40 text-amber-700 dark:text-amber-400'
}

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; resource: AdminResource; sessionSeq: number }

type ConfirmIntent = 'close' | 'reload' | null

const INITIAL_FORM_STATE: ResourceEditFormState = {
  dirty: false,
  saving: false,
  uploading: false
}

function editCopyFor(resource: AdminResource) {
  const handedOver = readPublicMirrorFacts(resource).staffMaintained
  const noticeSuffix = handedOver
    ? '写入管理日志（已交接资源不通知原发布者）'
    : '写入管理日志并按规则通知发布者'
  if (resource.status === 2) {
    return {
      successMessage: '修改已保存，资源仍待审核',
      saveHint: `保存后仍待审核，需另行审核；${noticeSuffix}`
    }
  }
  if (resource.status === 1) {
    return {
      successMessage: '修改已保存，资源仍保持封禁',
      saveHint: `保存后仍保持封禁，不会自动恢复；${noticeSuffix}`
    }
  }
  return {
    successMessage: '资源已保存',
    saveHint: `保存后保持正常状态；${noticeSuffix}`
  }
}

/**
 * Authorized dashboard editor for normal, banned and pending resources.
 * Reads with rating='all' without touching download access, isolates each
 * edit session from background list refreshes and late responses, and uses a
 * shadcn AlertDialog to confirm discarding unsaved changes.
 */
export function DashboardResourceEditDialog({
  target,
  reviewer,
  triggerElement = null,
  onClose,
  onSaved
}: {
  target: DashboardResourceEditTarget | null
  reviewer: { id: number; role: number }
  triggerElement?: HTMLElement | null
  onClose: () => void
  onSaved: (
    response: PatchResourceStableUpdateResponse,
    target: DashboardResourceEditTarget
  ) => void
}) {
  const [loadState, setLoadState] = useState<LoadState>({ status: 'idle' })
  const [reloading, setReloading] = useState(false)
  const [reloadError, setReloadError] = useState('')
  const [formState, setFormState] =
    useState<ResourceEditFormState>(INITIAL_FORM_STATE)
  const [confirmIntent, setConfirmIntent] = useState<ConfirmIntent>(null)

  const requestSeqRef = useRef(0)
  const sessionSeqRef = useRef(0)
  const pendingCloseRef = useRef(false)
  const activeTargetIdRef = useRef<number | null>(null)
  const targetRef = useRef<DashboardResourceEditTarget | null>(target)
  targetRef.current = target
  const formStateRef = useRef(formState)
  formStateRef.current = formState
  const loadStateRef = useRef(loadState)
  loadStateRef.current = loadState

  const loadResource = useCallback(
    async (resourceId: number, mode: 'initial' | 'reload') => {
      const seq = ++requestSeqRef.current
      if (mode === 'initial') {
        setLoadState({ status: 'loading' })
        setReloading(false)
        setReloadError('')
        setFormState(INITIAL_FORM_STATE)
        setConfirmIntent(null)
      } else {
        setReloading(true)
        setReloadError('')
      }

      const fail = (message: string) => {
        if (
          seq !== requestSeqRef.current ||
          activeTargetIdRef.current !== resourceId
        ) {
          return
        }
        if (mode === 'reload' && loadStateRef.current.status === 'ready') {
          setReloadError(message)
        } else {
          setLoadState({ status: 'error', message })
        }
      }

      try {
        const result = await kunFetchGet<
          { resources: AdminResource[]; total: number } | string
        >('/admin/resource', {
          page: 1,
          limit: 1,
          resourceId,
          rating: 'all'
        })
        if (
          seq !== requestSeqRef.current ||
          activeTargetIdRef.current !== resourceId
        ) {
          return
        }
        if (typeof result === 'string') {
          fail(result || '读取资源失败，请重试')
          return
        }
        const resource = result?.resources?.[0]
        if (!resource || resource.id !== resourceId || !(result.total > 0)) {
          fail('该资源不存在或当前不可访问，请刷新列表查看最新状态。')
          return
        }
        const context = captureResourceEditContext(resource)
        if (!context) {
          fail('链接版本信息缺失，请重新读取后再编辑。')
          return
        }
        const sessionSeq = ++sessionSeqRef.current
        setReloadError('')
        setFormState(INITIAL_FORM_STATE)
        setConfirmIntent(null)
        setLoadState({
          status: 'ready',
          resource: { ...resource, baseLinks: context.baseLinks },
          sessionSeq
        })
      } catch {
        fail('网络错误，读取资源失败，请重试')
      } finally {
        if (
          seq === requestSeqRef.current &&
          activeTargetIdRef.current === resourceId
        ) {
          setReloading(false)
        }
      }
    },
    []
  )

  const targetId = target?.id ?? null

  // Keyed strictly on targetId so background list refreshes never overwrite an
  // active editing session or its captured baseLinks.
  useEffect(() => {
    activeTargetIdRef.current = targetId
    if (targetId === null) {
      requestSeqRef.current += 1
      setLoadState({ status: 'idle' })
      setReloading(false)
      setReloadError('')
      setFormState(INITIAL_FORM_STATE)
      setConfirmIntent(null)
      return
    }
    void loadResource(targetId, 'initial')
  }, [targetId, loadResource])

  const handleFormStateChange = useCallback((next: ResourceEditFormState) => {
    setFormState(next)
  }, [])

  const hasUnsavedWork =
    loadState.status === 'ready' && (formState.dirty || formState.uploading)

  const requestClose = useCallback(() => {
    if (formStateRef.current.saving) return
    if (
      loadStateRef.current.status === 'ready' &&
      (formStateRef.current.dirty || formStateRef.current.uploading)
    ) {
      setConfirmIntent('close')
      return
    }
    requestSeqRef.current += 1
    onClose()
  }, [onClose])

  const requestReload = () => {
    if (
      targetId === null ||
      formState.saving ||
      formState.uploading ||
      reloading
    ) {
      return
    }
    if (formState.dirty) {
      setConfirmIntent('reload')
      return
    }
    void loadResource(targetId, 'reload')
  }

  const handleConfirmDiscard = () => {
    const intent = confirmIntent
    setConfirmIntent(null)
    if (intent === 'close') {
      requestSeqRef.current += 1
      // Defer closing the parent Dialog until after AlertDialog finishes
      // unmounting so Radix cleanly unwinds stacked aria-hidden/pointer-events.
      pendingCloseRef.current = true
      return
    }
    if (intent === 'reload' && targetId !== null) {
      void loadResource(targetId, 'reload')
    }
  }

  useEffect(() => {
    if (confirmIntent === null && pendingCloseRef.current) {
      pendingCloseRef.current = false
      onClose()
    }
  }, [confirmIntent, onClose])

  const open = target !== null
  const displayStatus =
    loadState.status === 'ready'
      ? loadState.resource.status
      : (target?.status ?? 0)
  const displayPatchName =
    loadState.status === 'ready'
      ? loadState.resource.patchName
      : (target?.patchName ?? '')
  const displayName =
    loadState.status === 'ready'
      ? loadState.resource.name
      : (target?.name ?? '')
  const editCopy =
    loadState.status === 'ready' ? editCopyFor(loadState.resource) : null

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && confirmIntent === null) requestClose()
        }}
      >
        <DialogContent
          className="flex max-h-[min(90dvh,54rem)] flex-col gap-3 overflow-hidden p-4 sm:max-w-3xl sm:p-6"
          onEscapeKeyDown={(event) => {
            if (confirmIntent !== null) {
              event.preventDefault()
              return
            }
            if (formState.saving || hasUnsavedWork) {
              event.preventDefault()
              requestClose()
            }
          }}
          onInteractOutside={(event) => {
            if (confirmIntent !== null) {
              event.preventDefault()
              return
            }
            const originalTarget = event.detail.originalEvent.target
            if (
              originalTarget instanceof HTMLElement &&
              originalTarget.closest(
                '[data-slot="select-content"], [data-slot="dropdown-menu-content"], [data-slot="alert-dialog-content"], [role="alertdialog"]'
              )
            ) {
              event.preventDefault()
              return
            }
            if (formState.saving || hasUnsavedWork) {
              event.preventDefault()
              requestClose()
            }
          }}
          onCloseAutoFocus={(event) => {
            if (
              triggerElement &&
              triggerElement.isConnected &&
              !(triggerElement as HTMLButtonElement).disabled
            ) {
              event.preventDefault()
              triggerElement.focus()
            }
          }}
        >
          <DialogHeader className="shrink-0 pr-8 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle>
                {target ? `编辑资源 #${target.id}` : '编辑资源'}
              </DialogTitle>
              {target ? (
                <Badge
                  variant="outline"
                  className={cn(STATUS_CLASS[displayStatus])}
                >
                  {RESOURCE_STATUS_MAP[displayStatus] ??
                    `状态 ${displayStatus}`}
                </Badge>
              ) : null}
              {loadState.status === 'ready' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="sm:ml-auto"
                  disabled={
                    formState.saving || formState.uploading || reloading
                  }
                  onClick={requestReload}
                >
                  {reloading ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <RefreshCw />
                  )}
                  {reloading ? '载入中…' : '载入最新版本'}
                </Button>
              ) : null}
            </div>
            <DialogDescription className="min-w-0 break-words">
              {displayPatchName
                ? `${displayPatchName} · ${displayName || '未命名资源'}`
                : displayName || '读取资源详情后在控制台内编辑'}
            </DialogDescription>
          </DialogHeader>

          {reloadError ? (
            <p
              role="alert"
              className="shrink-0 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm break-words text-destructive"
            >
              {reloadError}
            </p>
          ) : null}

          {loadState.status === 'loading' || loadState.status === 'idle' ? (
            <div
              role="status"
              aria-label="正在读取资源"
              className="space-y-3 py-2"
            >
              <Skeleton className="h-9 w-full" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
              <Skeleton className="h-44 w-full" />
            </div>
          ) : loadState.status === 'error' ? (
            <div className="space-y-3 py-2">
              <p
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm break-words text-destructive"
              >
                {loadState.message}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (targetId !== null) {
                      void loadResource(targetId, 'initial')
                    }
                  }}
                >
                  重试
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={requestClose}
                >
                  关闭
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <ResourceEditForm
                key={`${loadState.resource.id}:${loadState.sessionSeq}`}
                resource={loadState.resource}
                reviewerId={reviewer.id}
                reviewerRole={reviewer.role}
                disabled={reloading}
                confirmDiscardExternally
                onStateChange={handleFormStateChange}
                successMessage={editCopy?.successMessage}
                saveHint={editCopy?.saveHint}
                onCancel={requestClose}
                onSaved={(response) => {
                  const currentTarget = targetRef.current
                  if (
                    !currentTarget ||
                    currentTarget.id !== loadState.resource.id
                  ) {
                    return
                  }
                  onSaved(response, currentTarget)
                }}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {confirmIntent !== null ? (
        <AlertDialog
          open
          onOpenChange={(next) => {
            if (!next) setConfirmIntent(null)
          }}
        >
          <AlertDialogContent overlayClassName="z-[60]" className="z-[60]">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {confirmIntent === 'reload'
                  ? '载入最新版本？'
                  : '放弃未保存的修改？'}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {confirmIntent === 'reload'
                  ? '重新读取最新内容会放弃当前尚未保存的修改。如果读取失败，将保留你当前的草稿。'
                  : formState.uploading
                    ? '当前仍有文件正在上传或未保存的修改。关闭后这些改动不会被保存。'
                    : '当前有尚未保存的修改。关闭后这些改动会被放弃，不会写入服务器。'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>继续编辑</AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirmDiscard}
              >
                {confirmIntent === 'reload' ? '放弃并载入' : '放弃修改'}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  )
}
