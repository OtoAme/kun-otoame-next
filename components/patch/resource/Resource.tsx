'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  useDisclosure
} from '@heroui/react'
import { kunFetchDelete, kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { PublishResource } from './publish/PublishResource'
import { EditResourceDialog } from './edit/EditResourceDialog'
import { MoveResourceModal } from './move/MoveResourceModal'
import { resourceCardHref } from '~/utils/patch/resourceHref'
import type { AdminResourceMoveCacheResult } from '~/types/api/admin'
import { ResourceTabs } from './Tabs'
import { ResourceCreateAction } from './ResourceCreateAction'
import { KunLoading } from '~/components/kun/Loading'
import toast from 'react-hot-toast'
import { SUPPORTED_RESOURCE_SECTION } from '~/constants/resource'
import type { PatchResource } from '~/types/api/patch'
import { useUserStore } from '~/store/userStore'
import {
  ACTION_STALE_NOTICE,
  authorActionConfirmation,
  authorActionLabel,
  BACKUP_CHANGED_NOTICE,
  BACKUP_MISSING_NOTICE,
  confirmedExitAction,
  HANDOVER_SUCCESS,
  interpretPatchAuthorResponse,
  patchAuthorRequest,
  type AuthorResourceAction
} from './authorResourceAction'
import { isResourceGoneMessage } from './mergedResourceLocation'
import { readPublicMirrorFacts } from './publicMirrorFacts'
import { useMergedResourceNavigation } from './useMergedResourceNavigation'

interface Props {
  id: number
  vndbId: string
}

type ResourceSection = (typeof SUPPORTED_RESOURCE_SECTION)[number]

interface MoveNotice {
  resourceId: number
  name: string
  href: string
  token: string | null
}

function MoveCacheNotice({
  notice,
  onClose
}: {
  notice: MoveNotice
  onClose: () => void
}) {
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const inflight = useRef(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const refresh = async () => {
    if (!notice.token || inflight.current) return
    inflight.current = true
    setRefreshing(true)
    setError('')
    try {
      const result = await kunFetchPost<AdminResourceMoveCacheResult | string>(
        '/admin/resource/move',
        { action: 'refresh_cache', cacheReplayToken: notice.token }
      )
      if (!active.current) return
      if (typeof result === 'string' || result?.cacheRefreshed !== true) {
        setError(
          typeof result === 'string' ? result : '缓存刷新尚未确认，请稍后重试'
        )
        return
      }
      onClose()
      toast.success('缓存刷新已确认完成')
    } catch {
      if (active.current) setError('缓存刷新尚未确认，请稍后重试')
    } finally {
      inflight.current = false
      if (active.current) setRefreshing(false)
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
      <p
        role="status"
        className="min-w-0 flex-auto text-warning-800 dark:text-warning-300 [overflow-wrap:anywhere]"
      >
        资源 #{notice.resourceId} 已成功移动至《{notice.name}
        》，公开缓存尚未全部确认刷新。
        <a href={notice.href} className="text-primary underline">
          前往查看
        </a>
      </p>
      {notice.token && (
        <Button
          size="sm"
          variant="flat"
          color="warning"
          isDisabled={refreshing}
          isLoading={refreshing}
          onPress={() => void refresh()}
        >
          仅刷新缓存
        </Button>
      )}
      <Button size="sm" variant="light" onPress={onClose}>
        关闭
      </Button>
      {error && (
        <p role="alert" className="w-full text-danger [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
    </div>
  )
}

export const Resources = ({ id, vndbId }: Props) => {
  const { user, setMoemoepointBalance } = useUserStore((state) => state)
  const [loading, setLoading] = useState(true)
  const [listReady, setListReady] = useState(false)
  const [resources, setResources] = useState<PatchResource[]>([])
  const [selectedSection, setSelectedSection] =
    useState<ResourceSection>('galgame')

  useEffect(() => {
    let active = true
    const fetchData = async () => {
      setLoading(true)
      setListReady(false)
      try {
        const res = await kunFetchGet<PatchResource[] | string>(
          '/patch/resource',
          { patchId: Number(id) }
        )
        if (!active) return
        if (Array.isArray(res)) {
          setResources(res)
          setListReady(true)
        }
      } catch {
        if (!active) return
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchData()
    return () => {
      active = false
    }
  }, [id])

  const { relocateCachedMiss } = useMergedResourceNavigation({
    resources,
    listReady
  })

  const {
    isOpen: isOpenCreate,
    onOpen: onOpenCreate,
    onClose: onCloseCreate
  } = useDisclosure()

  const {
    isOpen: isOpenEdit,
    onOpen: onOpenEdit,
    onClose: onCloseEdit
  } = useDisclosure()
  const [editResource, setEditResource] = useState<PatchResource | null>(null)
  const [moveTarget, setMoveTarget] = useState<number | null>(null)
  const [moveNotice, setMoveNotice] = useState<MoveNotice | null>(null)
  const moveTrigger = useRef<HTMLButtonElement | null>(null)
  const resourceRegion = useRef<HTMLDivElement>(null)
  const canMove = user.role >= 3

  useEffect(() => {
    moveTrigger.current = null
    setMoveTarget(null)
    setMoveNotice(null)
  }, [id, user.uid, canMove])

  useEffect(() => {
    if (moveTarget !== null || !moveTrigger.current) return
    const trigger = moveTrigger.current
    moveTrigger.current = null
    if (trigger.isConnected && !trigger.disabled) trigger.focus()
    else resourceRegion.current?.focus({ preventScroll: true })
  }, [moveTarget])

  const {
    isOpen: isOpenDelete,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const [deleteResourceId, setDeleteResourceId] = useState(0)
  const [exitAction, setExitAction] = useState<AuthorResourceAction | null>(
    null
  )
  const [exitNotice, setExitNotice] = useState('')
  const [deleting, setDeleting] = useState(false)

  const liveExitAction = (resourceId: number): AuthorResourceAction | null => {
    const resource = resources.find((item) => item.id === resourceId)
    if (!resource) return null
    const facts = readPublicMirrorFacts(resource)
    return confirmedExitAction({
      userId: user.uid,
      userRole: user.role,
      resourceUserId: resource.userId,
      hasStaffBackup: facts.hasStaffBackup,
      staffMaintained: facts.staffMaintained
    })
  }

  const closeExit = () => {
    if (deleting) return
    setDeleteResourceId(0)
    setExitAction(null)
    setExitNotice('')
    onCloseDelete()
  }

  const openExit = (resourceId: number, action: AuthorResourceAction) => {
    setDeleteResourceId(resourceId)
    setExitAction(action)
    setExitNotice('')
    onOpenDelete()
  }

  const reloadResources = async () => {
    const res = await kunFetchGet<PatchResource[] | string>('/patch/resource', {
      patchId: Number(id)
    })
    if (Array.isArray(res)) setResources(res)
  }

  const handleExitResource = async () => {
    if (deleting || exitAction === null || deleteResourceId <= 0) return
    const live = liveExitAction(deleteResourceId)
    if (live !== exitAction) {
      setExitAction(live)
      setExitNotice(ACTION_STALE_NOTICE)
      return
    }
    const request = patchAuthorRequest(deleteResourceId, live)
    setDeleting(true)
    try {
      const response = await kunFetchDelete<unknown>(request.url, request.query)
      const result = interpretPatchAuthorResponse(live, response)
      if (!result.ok) {
        if (isResourceGoneMessage(result.message)) {
          const moved = await relocateCachedMiss(deleteResourceId)
          setDeleting(false)
          if (!moved) toast.error(result.message)
          return
        }
        if (
          result.message === BACKUP_CHANGED_NOTICE ||
          result.message === BACKUP_MISSING_NOTICE
        ) {
          setDeleting(false)
          setExitNotice(result.message)
          await reloadResources()
          return
        }
        toast.error(result.message)
        setDeleting(false)
        return
      }
      if (result.balanceUserId === user.uid) {
        setMoemoepointBalance(result.moemoepointBalance)
      }
      if (result.action === 'handed_over') {
        await reloadResources()
        toast.success(
          <span>
            {HANDOVER_SUCCESS}{' '}
            <a href={`/user/${user.uid}/resource`}>查看发布记录</a>
          </span>
        )
      } else {
        setResources((prev) =>
          prev.filter((resource) => resource.id !== deleteResourceId)
        )
        toast.success('删除资源链接成功')
      }
      setDeleting(false)
      setDeleteResourceId(0)
      setExitAction(null)
      setExitNotice('')
      onCloseDelete()
    } catch {
      toast.error('网络错误，请稍后重试')
      setDeleting(false)
    }
  }

  return (
    <div ref={resourceRegion} tabIndex={-1} className="mt-4 space-y-4">
      {canMove && moveNotice && (
        <div className="max-sm:px-5">
          <MoveCacheNotice
            key={moveNotice.resourceId}
            notice={moveNotice}
            onClose={() => setMoveNotice(null)}
          />
        </div>
      )}
      <div className="max-sm:px-5">
        <ResourceCreateAction onOpenCreate={onOpenCreate} />
      </div>

      {loading ? (
        <KunLoading hint="正在获取 OtomeGame 资源数据..." />
      ) : (
        <ResourceTabs
          vndbId={vndbId}
          patchId={Number(id)}
          resources={resources}
          setEditResource={setEditResource}
          onOpenEdit={onOpenEdit}
          onOpenMove={(resource) => {
            if (!canMove) return
            moveTrigger.current =
              resourceRegion.current?.querySelector<HTMLButtonElement>(
                `[data-resource-menu="${resource.id}"]`
              ) ?? null
            setMoveTarget(resource.id)
          }}
          onOpenDelete={openExit}
          selectedSection={selectedSection}
          setSelectedSection={setSelectedSection}
        />
      )}

      <Modal
        size="3xl"
        isOpen={isOpenCreate}
        onClose={onCloseCreate}
        scrollBehavior="outside"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        {isOpenCreate && (
          <PublishResource
            patchId={id}
            defaultSection={selectedSection}
            onClose={onCloseCreate}
            onSuccess={(res) => {
              setResources([...resources, res])
              onCloseCreate()
            }}
          />
        )}
      </Modal>

      <Modal
        size="3xl"
        isOpen={isOpenEdit}
        onClose={onCloseEdit}
        scrollBehavior="outside"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        {/* 每次打开都重新挂载：基点随打开一次性捕获，关闭即销毁草稿生命周期 */}
        {isOpenEdit && editResource && (
          <EditResourceDialog
            onClose={onCloseEdit}
            resource={editResource}
            onSuccess={(res) => {
              setResources((prevResources) =>
                prevResources.map((resource) =>
                  resource.id === res.id ? res : resource
                )
              )
              onCloseEdit()
            }}
          />
        )}
      </Modal>

      {canMove && moveTarget !== null && (
        <MoveResourceModal
          key={moveTarget}
          resourceId={moveTarget}
          patchId={id}
          onClose={() => setMoveTarget(null)}
          onMoved={(target, result) => {
            const href = resourceCardHref(target.uniqueId, moveTarget)
            setResources((current) =>
              current.filter((item) => item.id !== moveTarget)
            )
            setEditResource((current) =>
              current?.id === moveTarget ? null : current
            )
            setMoveTarget(null)
            if (!result.cacheRefreshed) {
              setMoveNotice({
                resourceId: moveTarget,
                name: target.name,
                href,
                token: result.cacheReplayToken
              })
            }
            toast.success(
              <span className="min-w-0 [overflow-wrap:anywhere]">
                资源已移动至「{target.name}」{' '}
                <a href={href} className="text-primary underline">
                  前往查看
                </a>
              </span>
            )
          }}
        />
      )}

      <Modal
        isOpen={isOpenDelete}
        onClose={closeExit}
        placement="center"
        isDismissable={!deleting}
        isKeyboardDismissDisabled={deleting}
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">
            {exitAction ? authorActionLabel(exitAction) : '删除资源链接'}
          </ModalHeader>
          <ModalBody>
            <p>
              {exitAction
                ? authorActionConfirmation(exitAction)
                : '备份状态已变化，请重新确认'}
            </p>
            {exitNotice ? <p>{exitNotice}</p> : null}
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={closeExit} isDisabled={deleting}>
              取消
            </Button>
            <Button
              color={exitAction === 'handover' ? 'primary' : 'danger'}
              onPress={() => void handleExitResource()}
              isDisabled={deleting || exitAction === null}
              isLoading={deleting}
            >
              {exitAction ? authorActionLabel(exitAction) : '确认'}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}
