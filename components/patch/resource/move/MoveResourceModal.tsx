'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import {
  Button,
  Checkbox,
  Chip,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem
} from '@heroui/react'
import { ArrowRightLeft, ImageOff, Loader2 } from 'lucide-react'
import {
  RESOURCE_MOVE_REASONS,
  RESOURCE_MOVE_REASON_MAP,
  RESOURCE_STATUS_MAP,
  type ResourceMoveReason
} from '~/constants/admin'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { sanitizePatchLookupQueryForRequest } from '~/utils/patch/parsePatchLookupInput'
import type {
  AdminPatchLookupItem,
  AdminPatchLookupResponse,
  AdminResourceMoveCacheResult,
  AdminResourceMovePreflightResponse,
  AdminResourceMoveResponse
} from '~/types/api/admin'

interface Props {
  resourceId: number
  patchId: number
  onClose: () => void
  onMoved: (
    target: AdminPatchLookupItem,
    result: AdminResourceMoveCacheResult
  ) => void
}

function Rating({ limit }: { limit: string }) {
  return limit === 'nsfw' ? (
    <Chip size="sm" color="danger" variant="flat">
      成人向 NSFW
    </Chip>
  ) : (
    <Chip size="sm" variant="flat">
      全年龄
    </Chip>
  )
}

function PatchSummary({ patch }: { patch: AdminPatchLookupItem }) {
  const [imageFailed, setImageFailed] = useState(false)
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2 text-left whitespace-normal">
      <span className="relative flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-default-100 text-default-500">
        {patch.banner && !imageFailed ? (
          <Image
            src={patch.banner}
            alt=""
            fill
            unoptimized
            sizes="64px"
            className="object-cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <ImageOff aria-hidden className="size-4" />
        )}
      </span>
      <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        <span className="block font-medium">{patch.name}</span>
        {patch.matchedAlias && (
          <span className="block text-xs text-default-600">
            别名：{patch.matchedAlias}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-default-600 tabular-nums">
          <Rating limit={patch.contentLimit} />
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

function TargetLookup({
  excludePatchId,
  onPick
}: {
  excludePatchId: number
  onPick: (item: AdminPatchLookupItem) => void
}) {
  const [raw, setRaw] = useState('')
  const [result, setResult] = useState<AdminPatchLookupResponse | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const seq = useRef(0)
  const query = sanitizePatchLookupQueryForRequest(raw)
  useEffect(() => {
    const request = ++seq.current
    setResult(null)
    setError('')
    if (!query) return
    const timer = setTimeout(async () => {
      try {
        const response = await kunFetchGet<AdminPatchLookupResponse | string>(
          '/admin/patch/lookup',
          { q: query, excludePatchId, limit: 8 }
        )
        if (request !== seq.current) return
        if (typeof response === 'string')
          setError(response || '搜索失败，请重试')
        else if (!Array.isArray(response?.items)) setError('搜索失败，请重试')
        else setResult(response)
      } catch {
        if (request === seq.current) setError('搜索失败，请重试')
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      seq.current++
    }
  }, [query, retry, excludePatchId])
  const candidates =
    result?.items.filter((item) => item.id !== excludePatchId) ?? []
  return (
    <div className="min-w-0 space-y-2">
      <Input
        label="搜索目标条目"
        labelPlacement="outside"
        placeholder="输入游戏标题、8 位条目 slug、#ID 或粘贴条目链接"
        value={raw}
        onValueChange={setRaw}
        autoComplete="off"
        classNames={{
          base: 'min-w-0',
          inputWrapper: 'min-w-0',
          input: 'min-w-0'
        }}
        endContent={
          query && !error && !result ? (
            <Loader2
              aria-hidden
              className="size-4 shrink-0 animate-spin text-default-500"
            />
          ) : null
        }
      />
      {error && (
        <div role="alert" className="flex items-center gap-2 text-danger">
          <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
          <Button
            size="sm"
            variant="flat"
            onPress={() => setRetry((value) => value + 1)}
          >
            重试
          </Button>
        </div>
      )}
      {result && (result.hint || !candidates.length) && (
        <p role="status" className="text-sm text-default-600">
          {result.hint || '没有找到匹配的游戏条目'}
        </p>
      )}
      {candidates.length > 0 && (
        <ul
          aria-label="搜索结果"
          className="max-h-60 min-w-0 divide-y divide-default-200 overflow-y-auto rounded-lg border border-default-200"
        >
          {candidates.map((item) => (
            <li key={item.id}>
              <Button
                type="button"
                variant="light"
                className="h-auto w-full min-w-0 justify-start px-2 py-3 whitespace-normal"
                onPress={() => onPick(item)}
              >
                <PatchSummary patch={item} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function MoveResourceModal({
  resourceId,
  patchId,
  onClose,
  onMoved
}: Props) {
  const [preflight, setPreflight] =
    useState<AdminResourceMovePreflightResponse | null>(null)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [target, setTarget] = useState<AdminPatchLookupItem | null>(null)
  const [reason, setReason] = useState<ResourceMoveReason>('wrong_patch')
  const [closeCase, setCloseCase] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [unknown, setUnknown] = useState(false)
  const submittingRef = useRef(false)
  const active = useRef(false)

  useEffect(() => {
    active.current = true
    let current = true
    setLoadError('')
    kunFetchGet<AdminResourceMovePreflightResponse | string>(
      '/admin/resource/move',
      { resourceId }
    )
      .then((response) => {
        if (!current) return
        if (typeof response === 'string')
          setLoadError(response || '读取资源失败，请重试')
        else if (
          response?.resource?.id !== resourceId ||
          !Array.isArray(response.unresolvedWrongPatchCases)
        )
          setLoadError('资源信息不完整，请刷新后重试')
        else if (response.resource.patchId !== patchId)
          setLoadError('该资源已移至其他条目，请刷新页面核对。')
        else setPreflight(response)
      })
      .catch(() => {
        if (current) setLoadError('读取资源失败，请重试')
      })
    return () => {
      current = false
      active.current = false
    }
  }, [patchId, resourceId, retry])

  const source = preflight?.resource
  const related = preflight?.unresolvedWrongPatchCases[0]
  const crossRating =
    source && target && source.patchContentLimit !== target.contentLimit
  const locked = submitting || unknown
  const canSubmit =
    source &&
    target &&
    source.patchId !== target.id &&
    !locked &&
    (!crossRating || confirmed)
  const close = () => {
    if (!submittingRef.current) onClose()
  }
  const submit = async () => {
    if (!source || !target || !canSubmit || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setError('')
    let response: AdminResourceMoveResponse | string
    try {
      response = await kunFetchPost<AdminResourceMoveResponse | string>(
        '/admin/resource/move',
        {
          items: [
            {
              resourceId: source.id,
              expectedFromPatchId: source.patchId,
              expectedStatus: source.status,
              expectedUpdatedAt: source.updatedAt,
              expectedFromContentLimit: source.patchContentLimit
            }
          ],
          targetPatchId: target.id,
          expectedTargetContentLimit: target.contentLimit,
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
      if (!active.current) return
      if (typeof response === 'string') {
        setError(response || '移动失败，请刷新核对资源状态')
        return
      }
      const result = response?.results?.[0]
      if (
        !result ||
        response.results.length !== 1 ||
        result.resourceId !== resourceId ||
        typeof response.cacheRefreshed !== 'boolean'
      ) {
        setUnknown(true)
        return
      }
      if (result.status !== 'moved') {
        setError(result.message || '移动失败，请刷新核对资源状态')
        return
      }
    } catch {
      if (active.current) setUnknown(true)
      return
    } finally {
      submittingRef.current = false
      if (active.current) setSubmitting(false)
    }
    onMoved(target, response)
  }

  return (
    <Modal
      isOpen
      size="2xl"
      scrollBehavior="inside"
      onClose={close}
      isDismissable={!submitting}
      isKeyboardDismissDisabled={submitting}
      hideCloseButton={submitting}
      classNames={{
        base: 'min-w-0',
        body: 'min-w-0',
        footer: 'flex-wrap gap-2'
      }}
    >
      <ModalContent>
        <ModalHeader className="min-w-0 items-center gap-2 pr-10">
          <ArrowRightLeft aria-hidden className="size-5 shrink-0" />
          移动资源
        </ModalHeader>
        <ModalBody className="min-w-0 gap-4 text-sm [overflow-wrap:anywhere]">
          {loadError ? (
            <div role="alert" className="space-y-2">
              <p className="text-danger">{loadError}</p>
              <Button
                size="sm"
                variant="flat"
                onPress={() => setRetry((value) => value + 1)}
              >
                重试
              </Button>
            </div>
          ) : !source || !preflight ? (
            <p role="status" className="flex items-center gap-2">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              正在读取资源信息…
            </p>
          ) : (
            <>
              <div className="min-w-0 space-y-2 rounded-xl border border-default-200 bg-default-50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 font-medium">
                    资源 #{source.id} · {source.name || '未命名资源'}
                  </span>
                  <Chip size="sm" variant="flat">
                    {RESOURCE_STATUS_MAP[source.status]}
                  </Chip>
                </div>
                <p>当前条目：{source.patchName}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-default-600">
                  <span className="font-mono">{source.patchUniqueId}</span>
                  <span>#{source.patchId}</span>
                  <Rating limit={source.patchContentLimit} />
                </div>
                <p className="text-xs text-default-600">
                  移动后资源保持原状态，已有下载授权继续有效。
                </p>
              </div>
              {related && (
                <div className="space-y-2">
                  <p>
                    未结的「资源发错游戏」事项：
                    {preflight.unresolvedWrongPatchCases
                      .map((row) => `#${row.id}`)
                      .join('、')}
                  </p>
                  <Checkbox
                    isSelected={closeCase}
                    onValueChange={setCloseCase}
                    isDisabled={locked}
                    classNames={{
                      base: 'max-w-full',
                      label: 'min-w-0 text-sm'
                    }}
                  >
                    同时将事项 #{related.id} 标记为「已移动」并结案
                  </Checkbox>
                </div>
              )}
              {preflight.linkedHelpPostCount > 0 && (
                <p className="text-default-600">
                  预检时有 {preflight.linkedHelpPostCount}{' '}
                  条原条目求助帖附带引用了该资源。移动后帖子仍留在原条目，仅自动解除对该资源卡的引用。
                </p>
              )}
              {target ? (
                <div className="min-w-0 space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">已选目标条目</span>
                    <Button
                      variant="flat"
                      size="sm"
                      isDisabled={locked}
                      onPress={() => {
                        setTarget(null)
                        setConfirmed(false)
                        setError('')
                      }}
                    >
                      更换
                    </Button>
                  </div>
                  <PatchSummary patch={target} />
                </div>
              ) : (
                <TargetLookup
                  excludePatchId={source.patchId}
                  onPick={setTarget}
                />
              )}
              <Select
                label="移动原因"
                selectedKeys={[reason]}
                disallowEmptySelection
                isDisabled={locked}
                onSelectionChange={(keys) => {
                  const value = Array.from(keys)[0]
                  const choice = RESOURCE_MOVE_REASONS.find(
                    (item) => item === value
                  )
                  if (choice) setReason(choice)
                }}
              >
                {RESOURCE_MOVE_REASONS.map((key) => (
                  <SelectItem
                    key={key}
                    textValue={RESOURCE_MOVE_REASON_MAP[key]}
                  >
                    {RESOURCE_MOVE_REASON_MAP[key]}
                  </SelectItem>
                ))}
              </Select>
              {crossRating && (
                <div className="space-y-2 rounded-xl border border-warning/50 bg-warning/10 p-3">
                  <p className="text-warning-800 dark:text-warning-300">
                    {target?.contentLimit === 'nsfw'
                      ? '全年龄 → 成人向。公开资源将仅对允许查看成人内容的用户可见。'
                      : source.patchContentLimit === 'nsfw'
                        ? '成人向 → 全年龄。公开资源将对全年龄用户可见，请确认内容适合公开展示。'
                        : '原条目和目标条目的分级设置不同，请核对公开受众。'}
                    已复制的外部下载地址无法撤回。
                  </p>
                  <Checkbox
                    isSelected={confirmed}
                    onValueChange={setConfirmed}
                    isDisabled={locked}
                    classNames={{
                      base: 'max-w-full',
                      label: 'min-w-0 text-sm'
                    }}
                  >
                    我已知晓跨内容分级移动的可见范围变化并确认移动
                  </Checkbox>
                </div>
              )}
            </>
          )}
        </ModalBody>
        <ModalFooter className="flex-wrap gap-2">
          {(error || unknown) && (
            <p
              role="alert"
              className="w-full min-w-0 rounded-lg border border-danger/40 bg-danger/10 p-2 text-sm text-danger [overflow-wrap:anywhere]"
            >
              {unknown
                ? '网络异常，移动结果未确认。请先刷新页面核对资源是否仍在当前条目，切勿盲目重复提交。'
                : error}
            </p>
          )}
          <Button variant="light" isDisabled={submitting} onPress={close}>
            {unknown ? '关闭' : '取消'}
          </Button>
          {!unknown && (
            <Button
              color="primary"
              isDisabled={!canSubmit}
              isLoading={submitting}
              onPress={() => void submit()}
            >
              确认移动
            </Button>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
