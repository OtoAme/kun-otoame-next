'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { NotificationTargetReady } from '~/components/message/NotificationTargetReady'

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
import { Checkbox } from '~/components/dashboard/ui/checkbox'
import { Textarea } from '~/components/dashboard/ui/textarea'
import {
  PATCH_SUBMISSION_PUBLISH_REWARD,
  PATCH_SUBMISSION_REASON_MAX_LENGTH,
  PATCH_SUBMISSION_REVIEW_STATE_CHANGED_MESSAGE
} from '~/constants/patchSubmission'
import { USER_ROLE_MAP } from '~/constants/user'
import { cn } from '~/lib/dashboard/utils'
import type { InboxItem } from '~/types/api/inbox'
import type { AdminPatchSubmissionDetail } from '~/app/api/admin/patch-submission/service'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { formatChinaDateTime } from '~/utils/fixedTimezoneDate'

import { CompanyDiagnostics } from './CompanyDiagnostics'
import { InboxDetailSkeleton } from './InboxDetailSkeleton'
import { PreviewFrame } from './PreviewFrame'
import { ReviewLayout } from './ReviewLayout'

type SubmissionInboxItem = Extract<InboxItem, { kind: 'submission' }>
type ReviewAction = 'approve' | 'request-changes' | 'reject' | 'violate'

interface SubmissionInboxDetailProps {
  item: SubmissionInboxItem
  reviewerId: number
  reviewerRole: number
  onProcessed: (key: string) => void
  onStateChanged: (key: string) => void
  /** Phone layout puts everything in page flow. */
  isPhone?: boolean
}

const STATUS_META: Record<
  AdminPatchSubmissionDetail['status'],
  {
    label: string
    variant: 'default' | 'secondary' | 'destructive' | 'outline'
  }
> = {
  draft: { label: '草稿', variant: 'outline' },
  pending: { label: '待审核', variant: 'secondary' },
  changes_requested: { label: '已要求修改', variant: 'outline' },
  rejected: { label: '已驳回', variant: 'outline' },
  published: { label: '已发布', variant: 'default' },
  violation: { label: '违规处理', variant: 'destructive' },
  deleted: { label: '已删除', variant: 'outline' }
}

const ACTION_LABEL: Record<ReviewAction, string> = {
  approve: '通过并发布',
  'request-changes': '要求修改',
  reject: '驳回',
  violate: '违规处理'
}

function roleLabel(role: number): string {
  const label = USER_ROLE_MAP[role as keyof typeof USER_ROLE_MAP]
  return typeof label === 'string' ? label : `未知角色（${role}）`
}

export function SubmissionInboxDetail({
  item,
  reviewerId,
  reviewerRole,
  onProcessed,
  onStateChanged,
  isPhone = false
}: SubmissionInboxDetailProps) {
  // 详情与错误都按 key+updated 关联保存，渲染时再校验，
  // 保证旧选择/旧版本的数据永远不会显示在新选择下。
  const [detailState, setDetailState] = useState<{
    key: string
    updated: string
    value: AdminPatchSubmissionDetail
  } | null>(null)
  const [errorState, setErrorState] = useState<{
    key: string
    updated: string
    message: string
  } | null>(null)
  const [loading, setLoading] = useState(true)

  const [reason, setReason] = useState('')
  const [overrideSelfReview, setOverrideSelfReview] = useState(false)
  const [working, setWorking] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<ReviewAction | null>(null)
  // 呈现动作：仅在打开新确认时同步更新，关闭（含 Radix 退出动画期 DOM 保留）保持，
  // 避免退出瞬间标题/说明/理由区/按钮退回默认动作；不参与任何写入条件。
  const [displayAction, setDisplayAction] = useState<ReviewAction>('approve')

  const mountedRef = useRef(true)
  const generationRef = useRef(0)
  const lockRef = useRef(false)
  // 渲染期间同步刷新选择引用，使 effect 之前完成的过期请求无法命中新选择。
  const keyRef = useRef(item.key)
  keyRef.current = item.key
  // 记录发起确认的按钮及其所属 key/updated，用于关闭时显式恢复焦点；
  // 外层快捷键经 .click() 触发，发起按钮未必是 document.activeElement。
  const triggerRef = useRef<{
    key: string
    updated: string
    element: HTMLButtonElement
  } | null>(null)
  const updatedRef = useRef(item.payload.updated)
  updatedRef.current = item.payload.updated

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      // 卸载时使仍在飞的请求失效（父组件按 item.key 重新挂载本组件）。
      generationRef.current += 1
    }
  }, [])

  const load = useCallback(async () => {
    if (!mountedRef.current) return
    const generation = ++generationRef.current
    const capturedKey = item.key
    const capturedUpdated = item.payload.updated
    setLoading(true)
    setErrorState(null)
    try {
      const result = await kunFetchGet<AdminPatchSubmissionDetail | string>(
        `/admin/patch-submission/${item.id}`
      )
      if (!mountedRef.current || generation !== generationRef.current) return
      if (typeof result === 'string') {
        setDetailState(null)
        setErrorState({
          key: capturedKey,
          updated: capturedUpdated,
          message: result.length > 0 ? result : '详情加载失败，请稍后重试'
        })
      } else {
        setDetailState({
          key: capturedKey,
          updated: capturedUpdated,
          value: result
        })
      }
    } catch {
      if (!mountedRef.current || generation !== generationRef.current) return
      setDetailState(null)
      setErrorState({
        key: capturedKey,
        updated: capturedUpdated,
        message: '网络错误，请检查网络连接后重试'
      })
    } finally {
      if (mountedRef.current && generation === generationRef.current) {
        setLoading(false)
      }
    }
  }, [item.id, item.key, item.payload.updated])

  // item.key / item.payload.updated 变化都会触发完整重取：
  // 同 ID 冲突刷新、同 ID 新版本都会重新加载详情。
  useEffect(() => {
    void load()
  }, [load])

  // 切换选中项或同 key 数据版本刷新时，一并清空过期的审核意见/自审勾选/对话框，
  // 避免旧版本关联的本地状态泄漏到新版本详情下。
  useEffect(() => {
    setReason('')
    setActionError(null)
    setOverrideSelfReview(false)
    setPendingAction(null)
    // 切项/换版本：旧发起按钮不属于当前选择，关闭时不恢复焦点。
    triggerRef.current = null
  }, [item.key, item.payload.updated])

  const detail =
    detailState !== null &&
    detailState.key === item.key &&
    detailState.updated === item.payload.updated
      ? detailState.value
      : null
  const fetchError =
    errorState !== null &&
    errorState.key === item.key &&
    errorState.updated === item.payload.updated
      ? errorState.message
      : null

  if (detail === null) {
    if (fetchError !== null && !loading) {
      return (
        <div className="space-y-3" aria-label="投稿详情加载失败">
          <p role="alert" className="text-sm text-destructive">
            {fetchError}
          </p>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            重试
          </Button>
        </div>
      )
    }
    return <InboxDetailSkeleton label="正在加载投稿详情" />
  }

  const statusMeta = STATUS_META[detail.status]
  const pending = detail.status === 'pending'
  const isSelf = detail.author.id === reviewerId
  const canOverride = isSelf && reviewerRole === 4
  const selfRefused = isSelf && reviewerRole === 3
  const companyDiagnostics = detail.preview?.companyDiagnostics ?? null
  const hasBlockingAmbiguities =
    (companyDiagnostics?.ambiguities.length ?? 0) > 0
  const externalDuplicates =
    detail.externalDuplicates ??
    detail.vndbDuplicates.map((item) => ({
      ...item,
      matchedFields: ['vndbId']
    }))
  const hasDuplicateInfo =
    externalDuplicates.length > 0 ||
    detail.duplicateConfirmed ||
    Boolean(detail.releaseIdConflict)

  const baseActionDisabled =
    !pending ||
    working ||
    reviewerRole < 3 ||
    selfRefused ||
    (canOverride && !overrideSelfReview)
  // A written reason means the reviewer intends to request changes, reject or
  // flag; approving would discard it unseen, so approval waits until it is
  // cleared.
  const reasonWritten = reason.trim().length > 0
  const approveDisabled =
    baseActionDisabled ||
    detail.preview === null ||
    hasBlockingAmbiguities ||
    Boolean(detail.releaseIdConflict) ||
    reasonWritten

  // 所有审核动作（含外层快捷键点击的标记按钮）统一先开确认；
  // 已有确认打开时不叠加、不嵌套，外层快捷键因此不再生效。
  const openConfirm = (action: ReviewAction, trigger: HTMLButtonElement) => {
    if (lockRef.current) return
    if (pendingAction !== null) return
    const trimmedReason = reason.trim()
    if (action !== 'approve') {
      if (trimmedReason.length === 0) {
        setActionError(
          action === 'violate'
            ? '违规处理必须先填写原因'
            : '请先填写审核意见（必填）'
        )
        return
      }
      if (trimmedReason.length > PATCH_SUBMISSION_REASON_MAX_LENGTH) {
        setActionError(
          `审核意见长度不能超过 ${PATCH_SUBMISSION_REASON_MAX_LENGTH} 字`
        )
        return
      }
    }
    setActionError(null)
    triggerRef.current = {
      key: item.key,
      updated: item.payload.updated,
      element: trigger
    }
    setDisplayAction(action)
    setPendingAction(action)
  }

  const runAction = async (action: ReviewAction) => {
    if (lockRef.current) return
    const trimmedReason = reason.trim()
    if (action !== 'approve') {
      if (trimmedReason.length === 0) {
        setActionError('请先填写审核意见（必填）')
        return
      }
      if (trimmedReason.length > PATCH_SUBMISSION_REASON_MAX_LENGTH) {
        setActionError(
          `审核意见长度不能超过 ${PATCH_SUBMISSION_REASON_MAX_LENGTH} 字`
        )
        return
      }
    }

    // 点击时捕获全部上下文，之后只认捕获值。
    const capturedKey = item.key
    const capturedUpdated = item.payload.updated
    const capturedId = item.id
    const capturedReason = trimmedReason
    const capturedOverride = canOverride && overrideSelfReview

    // 同步加锁，阻断 await 期间的重复点击。
    lockRef.current = true
    setWorking(true)
    setActionError(null)

    let succeeded = false
    let stateChanged = false
    try {
      const result = await kunFetchPost<string | Record<string, unknown>>(
        `/admin/patch-submission/${action}`,
        {
          submissionId: capturedId,
          overrideSelfReview: capturedOverride,
          ...(action === 'approve' ? {} : { reason: capturedReason })
        }
      )
      if (typeof result === 'string') {
        // 任何字符串都是业务错误；409 的状态变更消息按原样返回。
        if (result === PATCH_SUBMISSION_REVIEW_STATE_CHANGED_MESSAGE) {
          stateChanged = true
        } else if (
          mountedRef.current &&
          keyRef.current === capturedKey &&
          updatedRef.current === capturedUpdated
        ) {
          setActionError(result.length > 0 ? result : '操作失败，请稍后重试')
        }
      } else {
        succeeded = true
      }
    } catch {
      if (
        mountedRef.current &&
        keyRef.current === capturedKey &&
        updatedRef.current === capturedUpdated
      ) {
        setActionError('网络错误，操作未完成，请稍后重试')
      }
    } finally {
      lockRef.current = false
      if (mountedRef.current) {
        setWorking(false)
      }
    }

    // 父组件回调放在请求 try/catch 之外：回调内部异常不算业务失败；
    // 即使旧选择已卸载，仍携带捕获的 key 回调，父组件据此移除正确的项。
    if (stateChanged) {
      onStateChanged(capturedKey)
      return
    }
    if (succeeded) {
      if (
        mountedRef.current &&
        keyRef.current === capturedKey &&
        updatedRef.current === capturedUpdated
      ) {
        setReason('')
        setActionError(null)
        setOverrideSelfReview(false)
        // 成功移除当前项：不向即将移除的发起按钮恢复焦点。
        triggerRef.current = null
        setPendingAction(null)
      }
      onProcessed(capturedKey)
    }
  }

  // 无 Trigger 的受控 AlertDialog 关闭时默认落到 BODY；改为显式恢复焦点到
  // 仍连接、可用且属于当前 key/version 的发起按钮，其余情况不抢焦点。
  const handleCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    const trigger = triggerRef.current
    triggerRef.current = null
    if (
      trigger !== null &&
      trigger.key === item.key &&
      trigger.updated === item.payload.updated &&
      trigger.element.isConnected &&
      !trigger.element.disabled
    ) {
      trigger.element.focus()
    }
  }

  const title = (
    <div className="flex items-start justify-between gap-2">
      <NotificationTargetReady
        path="/dashboard/inbox"
        query={{ kind: 'submission', id: String(item.id) }}
        enabled={!loading && !fetchError}
      />
      <h3 className="min-w-0 break-all text-base font-semibold leading-snug">
        {detail.name}
      </h3>
      <Badge variant={statusMeta.variant} className="shrink-0">
        {statusMeta.label}
      </Badge>
    </div>
  )

  const account = (
    <a
      href={`/user/${detail.author.id}`}
      className="flex min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 hover:bg-accent"
    >
      {detail.author.avatar ? (
        <img
          src={detail.author.avatar}
          alt=""
          className="size-7 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
          {(detail.author.name[0] ?? '?').toUpperCase()}
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">
          {detail.author.name}
        </span>
        <span className="block text-xs text-muted-foreground">
          #{detail.author.id} · {roleLabel(detail.author.role)}
        </span>
      </span>
    </a>
  )

  const facts = [
    {
      label: '提交',
      value: detail.submittedAt ? formatChinaDateTime(detail.submittedAt) : '—'
    },
    {
      label: '押金',
      value: (
        <>
          <span className="tabular-nums">{detail.heldAmount}</span> 萌萌点
        </>
      )
    },
    ...(detail.externalSource
      ? [
          {
            label: '数据',
            value: `${detail.externalSource}${
              detail.externalFetchedAt
                ? ` · ${formatChinaDateTime(detail.externalFetchedAt)} 抓取`
                : ''
            }`
          }
        ]
      : []),
    ...(detail.reviewedBy
      ? [
          {
            label: '审核',
            value: (
              <>
                <a
                  href={`/user/${detail.reviewedBy.id}`}
                  className="underline-offset-4 hover:underline"
                >
                  {detail.reviewedBy.name}
                </a>
                {detail.reviewedAt
                  ? ` · ${formatChinaDateTime(detail.reviewedAt)}`
                  : ''}
              </>
            )
          }
        ]
      : []),
    ...(detail.reviewReason
      ? [
          {
            label: '意见',
            value: (
              <span className="whitespace-pre-wrap">{detail.reviewReason}</span>
            )
          }
        ]
      : []),
    ...(detail.publishedPatch
      ? [
          {
            label: '条目',
            value: (
              <a
                href={`/${detail.publishedPatch.uniqueId}`}
                className="underline-offset-4 hover:underline"
              >
                {detail.publishedPatch.name}
              </a>
            )
          }
        ]
      : [])
  ]

  const warnings =
    hasDuplicateInfo || companyDiagnostics ? (
      <div className="flex flex-col gap-3">
        {hasDuplicateInfo ? (
          <>
            <section
              aria-label="外部 ID 重复警告"
              className={cn(
                'space-y-2 rounded-md border p-3 text-sm',
                externalDuplicates.length > 0
                  ? 'border-amber-500/50 bg-amber-500/10'
                  : 'border-border'
              )}
            >
              <h4 className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4" aria-hidden />
                外部 ID 重复警告
              </h4>
              {detail.releaseIdConflict && (
                <p role="alert" className="text-destructive">
                  VNDB Release ID 不可重复，已被条目{' '}
                  {detail.releaseIdConflict.name}（
                  {detail.releaseIdConflict.uniqueId}）占用，无法批准。
                </p>
              )}
              {externalDuplicates.length > 0 ? (
                <>
                  <p>
                    以下已发布条目使用了相同的外部 ID（同一 ID
                    可能属于不同版本，是否通过由审核人判断）：
                  </p>
                  <ul className="ml-5 list-disc space-y-1">
                    {externalDuplicates.map((dup) => (
                      <li key={dup.uniqueId}>
                        <a
                          href={`/${dup.uniqueId}`}
                          className="underline underline-offset-4"
                        >
                          {dup.name}（{dup.uniqueId}）
                        </a>
                        <span className="ml-2 inline-flex flex-wrap gap-1">
                          {dup.matchedFields.map((field) => (
                            <Badge key={field} variant="outline">
                              {(
                                {
                                  vndbId: 'VNDB ID',
                                  bangumiId: 'Bangumi ID',
                                  steamId: 'Steam ID'
                                } as Record<string, string>
                              )[field] ?? field}
                            </Badge>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {detail.duplicatesTruncated ? (
                    <p className="text-xs text-muted-foreground">
                      仅列出前10条
                    </p>
                  ) : null}
                </>
              ) : null}
              {detail.duplicateConfirmed ? (
                <p>投稿人已确认知晓上述重复并仍然提交。</p>
              ) : externalDuplicates.length > 0 ? (
                <p>{pending ? '投稿者未确认' : '投稿者当时未确认'}</p>
              ) : null}
            </section>
          </>
        ) : null}

        {companyDiagnostics ? (
          <>
            <section className="space-y-3" aria-label="会社诊断">
              <h4 className="text-sm font-semibold">会社诊断</h4>
              <CompanyDiagnostics diagnostics={companyDiagnostics} />
            </section>
          </>
        ) : null}
      </div>
    ) : null

  const preview = detail.preview ? (
    <PreviewFrame
      fill
      src={`/preview/submission/${item.id}`}
      title="投稿前台预览"
    />
  ) : (
    <p className="rounded-md border p-4 text-sm text-muted-foreground">
      前台预览不可用，已禁用“通过并发布”。
    </p>
  )

  const form = (
    <section className="flex flex-col gap-2.5" aria-label="审核操作">
      {!pending ? (
        <p className="text-sm text-muted-foreground">
          该投稿当前状态为「{statusMeta.label}」，审核操作不可用，仅可查看。
        </p>
      ) : null}
      {reviewerRole < 3 ? (
        <p role="alert" className="text-sm text-destructive">
          当前账号没有审核权限，仅可查看。
        </p>
      ) : null}
      {selfRefused ? (
        <p role="alert" className="text-sm text-destructive">
          不能审核自己的投稿，请交由其他审核人处理。
        </p>
      ) : null}
      {canOverride ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id="submission-override-self-review"
            checked={overrideSelfReview}
            onCheckedChange={(checked) =>
              setOverrideSelfReview(checked === true)
            }
            disabled={working}
          />
          <label htmlFor="submission-override-self-review" className="text-sm">
            超级管理员自审（将记录日志）
          </label>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="submission-review-reason"
          className="text-sm font-medium"
        >
          审核意见
        </label>
        <Textarea
          id="submission-review-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={PATCH_SUBMISSION_REASON_MAX_LENGTH}
          rows={3}
          disabled={working || !pending}
          placeholder="填写给投稿人的审核意见"
          aria-describedby={
            actionError !== null && pendingAction === null
              ? 'submission-review-reason-hint submission-action-error'
              : 'submission-review-reason-hint'
          }
        />
        {/* One fixed-height line: its text changes, its height never does,
            so typing a reason never moves the buttons below. */}
        <p
          id="submission-review-reason-hint"
          aria-live="polite"
          className="flex min-h-4 items-start gap-2 text-xs leading-4 text-muted-foreground"
        >
          <span className="min-w-0 flex-1">
            {reasonWritten && pending
              ? '已填写意见，需先清空才能通过'
              : '要求修改、驳回、违规处理时必填'}
          </span>
          <span className="shrink-0 tabular-nums">
            {reason.length}/{PATCH_SUBMISSION_REASON_MAX_LENGTH}
          </span>
        </p>
      </div>

      {actionError !== null && pendingAction === null ? (
        <p
          role="alert"
          id="submission-action-error"
          className="text-sm text-destructive"
        >
          {actionError}
        </p>
      ) : null}

      {/* One left-aligned row of small buttons; the summary column is wide
          enough to keep all four on it. */}
      <div className="flex flex-nowrap items-center gap-1.5">
        <Button
          size="sm"
          data-inbox-action="positive"
          disabled={approveDisabled}
          onClick={(event) => openConfirm('approve', event.currentTarget)}
        >
          通过并发布
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={baseActionDisabled}
          onClick={(event) =>
            openConfirm('request-changes', event.currentTarget)
          }
        >
          要求修改
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={baseActionDisabled}
          onClick={(event) => openConfirm('reject', event.currentTarget)}
        >
          驳回
        </Button>
        <Button
          size="sm"
          variant="destructive"
          data-inbox-action="destructive"
          disabled={baseActionDisabled}
          onClick={(event) => openConfirm('violate', event.currentTarget)}
        >
          违规处理
        </Button>
      </div>
      {/* While a review is submitting, the open confirm dialog shows 处理中…
          on its button; nothing here appears or disappears. */}

      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>
          通过并发布：立即发布，返还冻结押金 {detail.heldAmount}，并发放{' '}
          {PATCH_SUBMISSION_PUBLISH_REWARD} 奖励。
        </li>
        <li>
          要求修改：押金 {detail.heldAmount}{' '}
          继续冻结，等待投稿人修改后重新提交。
        </li>
        <li>驳回：返还押金 {detail.heldAmount}。</li>
        <li>
          违规处理：没收押金 {detail.heldAmount}
          ，清空本次投稿内容并清理其上传文件。
        </li>
      </ul>

      {detail.preview === null ? (
        <p className="text-xs text-destructive">前台预览不可用，无法通过。</p>
      ) : null}
      {hasBlockingAmbiguities ? (
        <p className="text-xs text-destructive">
          存在阻塞性会社歧义，已禁用“通过并发布”。
        </p>
      ) : null}

      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          // 取消 / Esc 关闭且零写入；确认写请求在飞期间禁止关闭。
          if (!open && !working) setPendingAction(null)
        }}
      >
        <AlertDialogContent
          className="max-h-[85dvh] overflow-y-auto"
          onCloseAutoFocus={handleCloseAutoFocus}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              确认{ACTION_LABEL[displayAction]}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {displayAction === 'approve'
                ? `将立即发布该投稿，返还冻结押金 ${detail.heldAmount}，并发放 ${PATCH_SUBMISSION_PUBLISH_REWARD} 奖励；发布后不可在本页面撤销。`
                : displayAction === 'request-changes'
                  ? `押金 ${detail.heldAmount} 继续冻结，等待投稿人修改后重新提交。`
                  : displayAction === 'reject'
                    ? `将驳回该投稿并返还押金 ${detail.heldAmount}；驳回后不可在本页面撤销。`
                    : `将没收本次投稿冻结的押金 ${detail.heldAmount}，清空本次投稿内容并清理其上传文件，此操作不可撤销。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">审核对象</p>
            <p className="break-words">
              {detail.name}（投稿 #{detail.id}）
            </p>
          </div>
          {displayAction !== 'approve' ? (
            <div className="space-y-1 text-sm">
              <p className="text-muted-foreground">
                {displayAction === 'violate' ? '违规原因' : '审核意见'}
              </p>
              <p className="whitespace-pre-wrap break-words">{reason.trim()}</p>
            </div>
          ) : null}
          {actionError !== null ? (
            <p
              role="alert"
              id="review-action-dialog-error"
              className="text-sm text-destructive"
            >
              {actionError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>取消</AlertDialogCancel>
            <Button
              variant={displayAction === 'violate' ? 'destructive' : 'default'}
              disabled={baseActionDisabled}
              onClick={() => {
                // 唯一写入口：仅确认按钮调用原有写函数（内部仍含 ref 锁与捕获上下文）。
                if (pendingAction !== null) void runAction(pendingAction)
              }}
            >
              {working ? '处理中…' : `确认${ACTION_LABEL[displayAction]}`}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )

  return (
    <ReviewLayout
      title={title}
      account={account}
      facts={facts}
      warnings={warnings}
      form={form}
      preview={preview}
      isPhone={isPhone}
    />
  )
}
