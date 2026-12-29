'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Snippet } from '@heroui/snippet'
import { Button } from '@heroui/react'
import { Chip } from '@heroui/chip'
import { Tooltip } from '@heroui/tooltip'
import { Copy, Database, Link as LinkIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import { LINK_HEALTH_ERRORS } from '~/constants/linkHealth'
import { kunCopy } from '~/utils/kunCopy'
import { kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import { KunExternalLink } from '~/components/kun/external-link/ExternalLink'
import {
  isHealthAtLeast,
  maintenanceSnoozeExpired,
  mergeHealthProjection,
  readLinkHealth,
  readSnapshotId
} from './linkHealthDisplay'
import { requestExpiredHealthReread } from './useResourceLinkHealthUpdates'
import { LinkHealthDot } from './LinkHealthDot'
import { LinkHealthActions } from './LinkHealthActions'
import { NetdiskChip } from './NetdiskChip'
import { resolveDisplayedDiskKind } from '~/utils/resourceDiskKind'
import type {
  PatchResource,
  PatchResourceAccessLink,
  PatchResourceHealthAccessLink,
  PatchResourceHealthAccessResponse,
  PatchResourceLink,
  ResourceAccessQuota
} from '~/types/api/patch'
import type { LinkHealthSummary, LinkHealthView } from '~/types/api/linkHealth'

const displayBlack3Hash = (hash: string) => hash.replace(/^b3:/i, '')

export const isOpenAccessDeadline = (
  value: string | undefined,
  now = Date.now()
) => {
  if (!value) return false
  const time = Date.parse(value)
  return Number.isFinite(time) && time > now
}

const deadlineAllows = (value: string | undefined, now: number) =>
  value === undefined || isOpenAccessDeadline(value, now)

const wrapLongTextClass =
  'min-w-0 max-w-full break-all [overflow-wrap:anywhere]'
// HeroUI Snippet `pre` is whitespace-nowrap; important wrap beats the theme slot.
const credentialSnippetClassNames = {
  base: 'min-w-0 max-w-full',
  pre: `${wrapLongTextClass} !whitespace-pre-wrap`
}

/** 版本存在时的凭据/请求匹配：旧版本请求、迟到响应与恢复结果一律丢弃。 */
const versionMatches = (
  currentVersion: number | null,
  candidateVersion: number | null | undefined
): boolean =>
  currentVersion === null ? true : candidateVersion === currentVersion

interface Props {
  resource: PatchResource
  link: PatchResourceLink
  /** 从 1 开始的链接序号，用于显示「链接 #N」。 */
  linkIndex?: number
  restoredLink?: PatchResourceAccessLink
  restoredObtainedExpiresAt?: string
  restoredRevealedExpiresAt?: string
  /** Resource grant expiry, kept separate from this link's reveal deadline. */
  onResourceAuthorized?: (obtainedExpiresAt: string) => void
  /** Drops this link's restored credentials after its own deadline. */
  onCredentialsCleared?: (linkId: number) => void
  preview?: boolean
  /** 父级健康更新（两步对话框的报告结果），按版本/轮次有序合并。 */
  healthUpdate?: LinkHealthSummary | null
  /** Bubbles report/check/verify/resolve into the page projection. */
  onHealthResult?: (view: LinkHealthView) => void
}

export const ResourceDownloadCard = ({
  resource,
  link,
  linkIndex = 1,
  restoredLink,
  restoredObtainedExpiresAt,
  restoredRevealedExpiresAt,
  onResourceAuthorized,
  onCredentialsCleared,
  preview = false,
  healthUpdate = null,
  onHealthResult
}: Props) => {
  const [manualAccess, setManualAccess] = useState<{
    link: PatchResourceHealthAccessLink
    obtainedExpiresAt: string
    revealedExpiresAt?: string
    resourceId: number
    linkId: number
    version: number
    snapshotId: number
  } | null>(null)
  const [clock, setClock] = useState(() => Date.now())
  const [quota, setQuota] = useState<ResourceAccessQuota | null>(null)
  const [accessing, setAccessing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  // 动作/报告结果的本地投影，附带来源读取快照：只有同一快照内有效
  const [healthOverride, setHealthOverride] = useState<{
    view: LinkHealthSummary
    snapshotId: number
  } | null>(null)
  // 目标/版本/读取快照代际：过一次代际的迟到响应不得写回状态
  const mountedRef = useRef(true)
  const generationRef = useRef(0)
  const onCredentialsClearedRef = useRef(onCredentialsCleared)
  onCredentialsClearedRef.current = onCredentialsCleared

  const serverHealth = readLinkHealth(link)
  const linkVersion = serverHealth?.version ?? null
  const snapshotId = readSnapshotId(resource)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // 换资源、换目标、换版本或换读取快照：丢掉上一代的凭据与本地覆盖
  useEffect(() => {
    generationRef.current += 1
    setManualAccess(null)
    setHealthOverride(null)
    setQuota(null)
    setErrorMessage('')
    setAccessing(false)
  }, [resource.id, link.id, linkVersion, snapshotId])

  // 服务端快照追上或超过本地覆盖：弃用覆盖（同快照内按版本/轮次有序）
  useEffect(() => {
    if (!serverHealth) return
    setHealthOverride((current) =>
      current && !isHealthAtLeast(current.view, serverHealth) ? null : current
    )
  }, [serverHealth])

  // 单一当前有效投影：服务端快照 → 父级更新 → 本快照内动作结果，新者胜
  const health = useMemo(() => {
    const withParent = mergeHealthProjection(serverHealth, healthUpdate)
    const currentOverride =
      healthOverride && healthOverride.snapshotId === snapshotId
        ? healthOverride.view
        : null
    return mergeHealthProjection(withParent, currentOverride)
  }, [serverHealth, healthUpdate, healthOverride, snapshotId])

  // 本快照内发起的动作/报告结果：记录来源快照；换快照后来源响应被丢弃
  const applyHealthRef = useRef<(view: LinkHealthSummary) => void>(() => {})
  const appliedReread = useRef(new Set<string>())
  const expiredResume =
    health?.maintenance?.restriction === 'snoozed'
      ? health.maintenance.resumesAt
      : null

  useEffect(() => {
    if (
      !health ||
      !expiredResume ||
      !maintenanceSnoozeExpired(health.maintenance)
    ) {
      return
    }
    const origin = snapshotId
    const version = health.version
    const linkId = link.id
    const attempt = `${origin}@${linkId}@${version}@${expiredResume}`
    if (appliedReread.current.has(attempt)) return
    appliedReread.current.add(attempt)
    const resourceObject = resource
    void requestExpiredHealthReread({
      patchId: resourceObject.patchId,
      resourceId: resourceObject.id,
      linkId,
      version,
      resumesAt: expiredResume,
      snapshotId: origin,
      stillOrigin: () => readSnapshotId(resourceObject) === origin
    }).then((view) => {
      if (!view || readSnapshotId(resourceObject) !== origin) return
      if (
        view.patchId !== resourceObject.patchId ||
        view.resourceId !== resourceObject.id ||
        view.linkId !== linkId ||
        view.version !== version
      ) {
        return
      }
      applyHealthRef.current(view)
    })
  }, [expiredResume, health, link.id, resource, snapshotId])

  const applyLocalHealthResult = (view: LinkHealthSummary) => {
    setHealthOverride((current) => {
      const previous =
        current && current.snapshotId === snapshotId ? current.view : null
      const merged = mergeHealthProjection(
        mergeHealthProjection(serverHealth, previous),
        view
      )
      return merged ? { view: merged, snapshotId } : current
    })
    const candidate = view as LinkHealthView
    if (
      typeof candidate.patchId === 'number' &&
      typeof candidate.resourceId === 'number' &&
      typeof candidate.linkId === 'number'
    ) {
      onHealthResult?.(candidate)
    }
  }
  applyHealthRef.current = applyLocalHealthResult

  const restoredAccessedLink =
    restoredLink?.id === link.id &&
    versionMatches(
      linkVersion,
      (restoredLink as PatchResourceHealthAccessLink).version ?? null
    )
      ? restoredLink
      : null
  const previewLink: PatchResourceAccessLink | null =
    preview && link.content
      ? {
          id: link.id,
          storage: link.storage,
          size: link.size,
          content: link.content,
          code: link.code ?? '',
          password: link.password ?? '',
          hash: ''
        }
      : null
  const matchedManual =
    manualAccess &&
    manualAccess.resourceId === resource.id &&
    manualAccess.linkId === link.id &&
    manualAccess.snapshotId === snapshotId &&
    versionMatches(linkVersion, manualAccess.version)
      ? manualAccess
      : null
  const obtainedExpiresAt =
    matchedManual?.obtainedExpiresAt ||
    (restoredAccessedLink ? (restoredObtainedExpiresAt ?? '') : '') ||
    link.obtainedExpiresAt ||
    ''
  const revealDeadline = matchedManual
    ? matchedManual.revealedExpiresAt
    : restoredAccessedLink
      ? restoredRevealedExpiresAt
      : link.revealedExpiresAt
  const deadlineClosed =
    revealDeadline !== undefined && !isOpenAccessDeadline(revealDeadline, clock)
  const accessedLink = preview
    ? previewLink
    : deadlineClosed
      ? null
      : (matchedManual?.link ?? restoredAccessedLink)
  const credentialsOpen = Boolean(accessedLink)

  const dropCredentials = (linkId: number) => {
    setManualAccess(null)
    setErrorMessage('')
    setClock(Date.now())
    onCredentialsClearedRef.current?.(linkId)
  }

  useEffect(() => {
    if (!revealDeadline || !isOpenAccessDeadline(revealDeadline, Date.now())) {
      if (revealDeadline && !isOpenAccessDeadline(revealDeadline, Date.now())) {
        setManualAccess(null)
        setErrorMessage('')
        onCredentialsClearedRef.current?.(link.id)
      }
      return
    }
    const delay = Date.parse(revealDeadline) - Date.now()
    const timer = window.setTimeout(
      () => dropCredentials(link.id),
      Math.max(0, delay) + 1
    )
    return () => window.clearTimeout(timer)
  }, [revealDeadline, link.id])

  const handleClickDownload = async () => {
    if (preview) return
    await kunFetchPut<KunResponse<{}>>('/patch/resource/download', {
      patchId: resource.patchId,
      resourceId: resource.id,
      linkId: link.id
    })
  }

  const handleAccessLink = async () => {
    if (preview) return
    const generation = generationRef.current
    const requestVersion = linkVersion
    const requestSnapshotId = snapshotId
    const requestResourceId = resource.id
    const requestLinkId = link.id
    setAccessing(true)
    setErrorMessage('')

    try {
      const response = await kunFetchPost<
        PatchResourceHealthAccessResponse | string
      >('/patch/resource/download/access', {
        patchId: resource.patchId,
        resourceId: resource.id,
        linkId: link.id
      })

      // 迟到/过期代际响应：组件已切目标或已换版本，丢弃
      if (!mountedRef.current || generation !== generationRef.current) {
        return
      }
      if (typeof response === 'string') {
        setErrorMessage(response)
        toast.error(response)
        return
      }
      if (!versionMatches(requestVersion, response.link.version)) {
        const message = LINK_HEALTH_ERRORS.version_conflict.message
        setErrorMessage(message)
        toast.error(message)
        return
      }
      if (
        resource.id !== requestResourceId ||
        (typeof response.link.revealedExpiresAt === 'string' &&
          !isOpenAccessDeadline(response.link.revealedExpiresAt))
      ) {
        dropCredentials(requestLinkId)
        return
      }

      setManualAccess({
        link: response.link,
        obtainedExpiresAt: response.access.obtainedExpiresAt,
        revealedExpiresAt: response.link.revealedExpiresAt,
        resourceId: requestResourceId,
        linkId: requestLinkId,
        version: response.link.version,
        snapshotId: requestSnapshotId
      })
      onResourceAuthorized?.(response.access.obtainedExpiresAt)
      setQuota(
        response.access.kind === 'resource_granted' && response.quota
          ? response.quota
          : null
      )
    } catch {
      if (mountedRef.current && generation === generationRef.current) {
        const message = '获取下载链接失败，请稍后重试'
        setErrorMessage(message)
        toast.error(message)
      }
    } finally {
      if (mountedRef.current && generation === generationRef.current) {
        setAccessing(false)
      }
    }
  }

  const renderHash = (hash: string) =>
    link.storage === 's3' && hash ? (
      <div className="space-y-1">
        <p className="text-sm">
          BLACK3 校验码 (您可以根据此校验码校验下载文件完整性)
        </p>
        <Snippet
          symbol=""
          className="flex min-w-0 max-w-full overflow-auto whitespace-normal"
          classNames={credentialSnippetClassNames}
        >
          {displayBlack3Hash(hash)}
        </Snippet>
      </div>
    ) : null

  const accessButtonText =
    link.revealed === true && deadlineAllows(link.revealedExpiresAt, clock)
      ? '查看已获取链接'
      : '获取下载链接'

  const healthMutationProps = health
    ? {
        patchId: resource.patchId,
        resourceId: resource.id,
        link: health
      }
    : null
  const diskKind = resolveDisplayedDiskKind({
    storage: link.storage,
    content: accessedLink?.content || link.content,
    diskKind: link.diskKind,
    healthProvider: health?.latestCheck?.provider
  })

  const copyChip = (label: '提取码' | '解压码', value: string) => (
    <Tooltip content={`点击复制${label}`}>
      <Button
        size="sm"
        radius="full"
        color="primary"
        variant="flat"
        aria-label={`复制${label} ${value}`}
        startContent={<Copy className="size-3 shrink-0" aria-hidden />}
        className={`h-auto min-h-6 justify-start gap-1 whitespace-normal px-2 py-0.5 text-left text-tiny ${wrapLongTextClass}`}
        onPress={() => kunCopy(value)}
      >
        <span className={wrapLongTextClass}>
          {label} <span className="font-mono">{value}</span>
        </span>
      </Button>
    </Tooltip>
  )

  const credentials =
    credentialsOpen && accessedLink ? (
      <>
        <div className="min-w-0 max-w-full">
          <KunExternalLink
            className={`inline-flex ${wrapLongTextClass} w-fit`}
            onPress={handleClickDownload}
            underline="always"
            link={accessedLink.content}
          >
            <span className={wrapLongTextClass}>{accessedLink.content}</span>
          </KunExternalLink>
        </div>

        {(accessedLink.code || accessedLink.password) && (
          <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
            {accessedLink.code && copyChip('提取码', accessedLink.code)}
            {accessedLink.password && copyChip('解压码', accessedLink.password)}
          </div>
        )}

        {/* The BLACK3 hash only matters once there is a file to check, so it
            appears with the revealed address rather than before access. */}
        {renderHash(accessedLink.hash || link.hash)}
      </>
    ) : preview ? (
      <p className="text-sm text-default-500">该链接暂无可预览的地址</p>
    ) : (
      <>
        <Button
          color="primary"
          variant="flat"
          size="sm"
          className="w-fit"
          isLoading={accessing}
          isDisabled={accessing}
          startContent={!accessing ? <LinkIcon className="size-4" /> : null}
          onPress={handleAccessLink}
        >
          {accessButtonText}
        </Button>

        {errorMessage && (
          <p role="alert" className="text-sm text-danger">
            {errorMessage}
          </p>
        )}
      </>
    )

  const healthActionProps =
    !preview && healthMutationProps
      ? {
          ...healthMutationProps,
          onChanged: applyLocalHealthResult
        }
      : null

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-2">
      {/* The check icon sits outside the wrapping chip row so it always lines
          up with the first line of chips. */}
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <Chip
            size="sm"
            variant="flat"
            classNames={{ content: 'tabular-nums text-default-500' }}
          >
            <span className="sr-only">链接 </span>#{linkIndex}
          </Chip>
          <NetdiskChip kind={diskKind} />
          {link.size ? (
            <Chip
              size="sm"
              variant="flat"
              startContent={<Database className="size-3" aria-hidden />}
            >
              {link.size}
            </Chip>
          ) : null}
          {health ? <LinkHealthDot link={health} /> : null}
        </div>

        {healthActionProps ? (
          <LinkHealthActions group="maintain" {...healthActionProps} />
        ) : null}
      </div>

      {credentials}

      {quota && quota.remaining.daily <= 2 && (
        <p className="text-sm text-default-500" role="status">
          您当前是游客，今日还可获取 {quota.remaining.daily} 个游戏资源条目
        </p>
      )}

      {healthActionProps ? (
        <LinkHealthActions group="decide" {...healthActionProps} />
      ) : null}
    </div>
  )
}
