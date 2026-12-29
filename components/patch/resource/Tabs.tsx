'use client'

import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  Button,
  Card,
  CardHeader,
  CardBody,
  Chip,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownSection,
  DropdownTrigger,
  User,
  Tab,
  Tabs,
  useDisclosure
} from '@heroui/react'
import {
  ArrowRightLeft,
  Edit,
  Flag,
  MoreHorizontal,
  Share2,
  Trash2
} from 'lucide-react'
import { useUserStore } from '~/store/userStore'
import { ResourceInfo } from './ResourceInfo'
import { ResourceDownload } from './ResourceDownload'
import { ResourceCaseBadge } from '~/components/case/ResourceCaseBadge'
import { ReportResourceDialog } from '~/components/case/ReportResourceButton'
import { copyResourceShareLink } from './resourceShare'
import { useResourceLinkHealthUpdates } from './useResourceLinkHealthUpdates'
import {
  RESOURCE_SECTION_MAP,
  SUPPORTED_RESOURCE_SECTION
} from '~/constants/resource'
import { accessResourceLinksForEdit } from './accessResourceLinksForEdit'
import { kunFetchPost } from '~/utils/kunFetch'
import { KunLoading } from '~/components/kun/Loading'
import { KunNull } from '~/components/kun/Null'
import type { PatchResource } from '~/types/api/patch'
import Link from 'next/link'
import { kunMoyuMoe } from '~/config/moyu-moe'
import toast from 'react-hot-toast'
import { canManageResource } from './resourcePermissions'
import {
  authorResourceLocked,
  confirmedExitAction,
  type AuthorResourceAction
} from './authorResourceAction'
import { readPublicMirrorFacts } from './publicMirrorFacts'
import { partitionByPublisherRole } from './resourceGrouping'

type ResourceSection = (typeof SUPPORTED_RESOURCE_SECTION)[number]

// On phones each group is one bordered box: resource cards become full-width
// rows inside it, separated by their own top border instead of a gap and side
// borders, so the group frame and the dividers share one line style. The last
// row rounds its bottom corners so its background stays inside the frame.
const GROUP_CARD_CLASS =
  'min-w-0 max-w-full overflow-visible max-sm:border max-sm:border-default-200 max-sm:shadow-none'
const GROUP_BODY_CLASS =
  'min-w-0 max-w-full gap-3 overflow-visible max-sm:gap-0 max-sm:p-0'
const RESOURCE_CARD_CLASS =
  'min-w-0 max-w-full overflow-visible border border-default-200 max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:last:rounded-b-large'
// Phones draw the highlight inside the row so it stays within the group frame.
const RESOURCE_CARD_HIGHLIGHT_CLASS =
  'ring-2 ring-primary ring-offset-2 ring-offset-background max-sm:ring-inset max-sm:ring-offset-0'

interface Props {
  vndbId: string
  /** 当前条目 ID，用于报告问题时携带 expectedPatchId 校验。 */
  patchId: number
  resources: PatchResource[]
  setEditResource: (resources: PatchResource) => void
  onOpenEdit: () => void
  onOpenMove: (resource: PatchResource) => void
  onOpenDelete: (resourceId: number, action: AuthorResourceAction) => void
  selectedSection: ResourceSection
  setSelectedSection: (section: ResourceSection) => void
}

const ResourceCard = ({
  resource,
  patchId,
  highlighted,
  canManage,
  editLoading,
  onEdit,
  onMove,
  onDelete,
  userId,
  userRole
}: {
  resource: PatchResource
  patchId: number
  highlighted: boolean
  canManage: boolean
  editLoading: boolean
  onMove: Props['onOpenMove']
  onEdit: (resource: PatchResource, focusLinkId?: number) => void
  onDelete: (action: AuthorResourceAction) => void
  userId: number
  userRole: number
}) => {
  const facts = readPublicMirrorFacts(resource)
  const viewer = {
    userId,
    userRole,
    resourceUserId: resource.userId,
    hasStaffBackup: facts.hasStaffBackup,
    staffMaintained: facts.staffMaintained
  }
  const locked = authorResourceLocked(viewer)
  const exitAction = confirmedExitAction(viewer)
  const manageAction = canManage && !locked ? exitAction : null
  const { healthUpdateFor, onReported } = useResourceLinkHealthUpdates(resource)
  const report = useDisclosure()

  return (
    <Card
      id={`resource-${resource.id}`}
      shadow="none"
      radius="lg"
      className={
        highlighted
          ? `${RESOURCE_CARD_CLASS} ${RESOURCE_CARD_HIGHLIGHT_CLASS}`
          : RESOURCE_CARD_CLASS
      }
    >
      <CardBody className="min-w-0 max-w-full space-y-2 overflow-visible p-3">
        <div className="flex items-start justify-between gap-x-3 gap-y-1">
          <ResourceInfo resource={resource} />
          <Dropdown className="min-w-0" placement="bottom-end">
            <DropdownTrigger>
              <Button
                data-resource-menu={resource.id}
                size="sm"
                variant="light"
                isIconOnly
                isDisabled={editLoading}
                isLoading={editLoading}
                aria-label="资源操作"
                className="ms-auto shrink-0"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownTrigger>
            <DropdownMenu aria-label="资源操作">
              <DropdownSection
                aria-label="分享与反馈"
                showDivider={Boolean(manageAction)}
              >
                <DropdownItem
                  key="share"
                  startContent={<Share2 className="size-4" />}
                  onPress={() => void copyResourceShareLink(resource)}
                >
                  复制分享链接
                </DropdownItem>
                <DropdownItem
                  key="report"
                  startContent={<Flag className="size-4" />}
                  onPress={report.onOpen}
                >
                  遇到问题
                </DropdownItem>
              </DropdownSection>
              {manageAction ? (
                <DropdownSection aria-label="管理资源">
                  <DropdownItem
                    key="edit"
                    startContent={<Edit className="size-4" />}
                    onPress={() => onEdit(resource)}
                  >
                    编辑
                  </DropdownItem>
                  {userRole >= 3 ? (
                    <DropdownItem
                      key="move"
                      startContent={<ArrowRightLeft className="size-4" />}
                      onPress={() => onMove(resource)}
                    >
                      移动资源
                    </DropdownItem>
                  ) : null}
                  <DropdownItem
                    key={manageAction}
                    className={
                      manageAction === 'delete' ? 'text-danger' : undefined
                    }
                    color={manageAction === 'delete' ? 'danger' : 'default'}
                    startContent={
                      manageAction === 'delete' ? (
                        <Trash2 className="size-4" />
                      ) : undefined
                    }
                    onPress={() => onDelete(manageAction)}
                  >
                    {manageAction === 'handover' ? '交由站方维护' : '删除'}
                  </DropdownItem>
                </DropdownSection>
              ) : null}
            </DropdownMenu>
          </Dropdown>
        </div>
        {resource.caseSummaries?.length ? (
          <div className="flex flex-wrap gap-2">
            {resource.caseSummaries.map((summary) => (
              <ResourceCaseBadge key={summary.kind} summary={summary} />
            ))}
          </div>
        ) : null}
        <ResourceDownload
          resource={resource}
          hideReportButton
          healthUpdateFor={healthUpdateFor}
          onHealthResult={onReported}
          onEdit={
            locked
              ? undefined
              : (target, focusLinkId) => onEdit(target, focusLinkId)
          }
        />
        <ReportResourceDialog
          resource={resource}
          patchId={patchId}
          healthUpdateFor={healthUpdateFor}
          onReported={onReported}
          isOpen={report.isOpen}
          onClose={report.onClose}
        />
      </CardBody>
    </Card>
  )
}

export const ResourceTabs = ({
  vndbId,
  patchId,
  resources,
  setEditResource,
  onOpenEdit,
  onOpenMove,
  onOpenDelete,
  selectedSection,
  setSelectedSection
}: Props) => {
  const searchParams = useSearchParams()
  const { user } = useUserStore((state) => state)
  const [highlightedResourceId, setHighlightedResourceId] = useState<
    number | null
  >(null)
  const [editLoadingResourceId, setEditLoadingResourceId] = useState<
    number | null
  >(null)
  const RESOURCE_SECTION_TABS_ID = 'patch-resource-section-tabs'

  const targetResourceId = useMemo(() => {
    const rawResourceId = searchParams.get('resourceId')
    if (!rawResourceId) {
      return null
    }

    const parsedResourceId = Number(rawResourceId)
    return Number.isSafeInteger(parsedResourceId) && parsedResourceId > 0
      ? parsedResourceId
      : null
  }, [searchParams])

  const targetResourceSection = useMemo(() => {
    const section = searchParams.get('resourceSection')
    return SUPPORTED_RESOURCE_SECTION.includes(section as ResourceSection)
      ? (section as ResourceSection)
      : null
  }, [searchParams])

  useEffect(() => {
    if (targetResourceId) {
      const targetResource = resources.find(
        (resource) => resource.id === targetResourceId
      )
      if (targetResource) {
        setSelectedSection(targetResource.section as ResourceSection)
        return
      }
    }

    if (targetResourceSection) {
      setSelectedSection(targetResourceSection)
    }
  }, [resources, setSelectedSection, targetResourceId, targetResourceSection])

  useEffect(() => {
    if (!targetResourceId) {
      return
    }

    const targetElement = document.getElementById(
      `resource-${targetResourceId}`
    )
    if (!targetElement) {
      setHighlightedResourceId(null)
      return
    }

    targetElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlightedResourceId(targetResourceId)

    const timer = window.setTimeout(() => {
      setHighlightedResourceId((current) =>
        current === targetResourceId ? null : current
      )
    }, 3000)

    return () => window.clearTimeout(timer)
  }, [resources, selectedSection, targetResourceId])

  const categorizedResources = SUPPORTED_RESOURCE_SECTION.reduce(
    (acc, section) => {
      acc[section] = resources.filter((r) => r.section === section)
      return acc
    },
    {} as Record<ResourceSection, PatchResource[]>
  )

  const handleOpenEditResource = async (
    resource: PatchResource,
    focusLinkId?: number
  ) => {
    setEditLoadingResourceId(resource.id)

    try {
      const hydratedResource = await accessResourceLinksForEdit(
        resource,
        kunFetchPost,
        focusLinkId
      )
      if (typeof hydratedResource === 'string') {
        toast.error(hydratedResource)
        return
      }

      setEditResource(hydratedResource)
      onOpenEdit()
    } catch {
      toast.error('获取资源链接失败，请稍后重试')
    } finally {
      setEditLoadingResourceId(null)
    }
  }

  const renderResourceCard = (resource: PatchResource) => (
    <ResourceCard
      key={resource.id}
      resource={resource}
      patchId={patchId}
      highlighted={highlightedResourceId === resource.id}
      canManage={canManageResource({
        resourceUserId: resource.userId,
        userId: user.uid,
        userRole: user.role
      })}
      editLoading={editLoadingResourceId === resource.id}
      userId={user.uid}
      userRole={user.role}
      onEdit={(target, focusLinkId) =>
        void handleOpenEditResource(target, focusLinkId)
      }
      onMove={onOpenMove}
      onDelete={(action) => onOpenDelete(resource.id, action)}
    />
  )

  return (
    <Tabs
      id={RESOURCE_SECTION_TABS_ID}
      selectedKey={selectedSection}
      onSelectionChange={(key) => setSelectedSection(key as ResourceSection)}
      className="mb-4 scroll-mt-24"
      classNames={{
        base: 'max-sm:w-full',
        tabList: 'max-sm:w-full',
        panel: 'max-sm:px-0'
      }}
    >
      {SUPPORTED_RESOURCE_SECTION.map((section) => {
        const sectionResources = categorizedResources[section]
        const sectionCount = sectionResources.length
        const { official, community } =
          partitionByPublisherRole(sectionResources)

        return (
          <Tab
            key={section}
            title={
              <div className="flex items-center gap-2">
                <span>{RESOURCE_SECTION_MAP[section]}</span>
                <Chip
                  size="sm"
                  variant="bordered"
                  className="border-default-300 bg-transparent text-inherit"
                >
                  {sectionCount}
                </Chip>
              </div>
            }
            className="w-full"
          >
            <div className="space-y-6">
              {official.length > 0 && (
                <Card className={GROUP_CARD_CLASS}>
                  <CardHeader>
                    <Link href="/">
                      <User
                        avatarProps={{
                          src: '/favicon.webp',
                          classNames: {
                            base: 'bg-transparent'
                          }
                        }}
                        description={`${kunMoyuMoe.titleShort} 官方提供的 OtomeGame 下载资源`}
                        name={`${kunMoyuMoe.titleShort} 官方 (推荐下载)`}
                      />
                    </Link>
                  </CardHeader>
                  <CardBody className={GROUP_BODY_CLASS}>
                    {official.map((res) => renderResourceCard(res))}
                  </CardBody>
                </Card>
              )}

              {community.length > 0 && (
                <Card className={GROUP_CARD_CLASS}>
                  <CardHeader>
                    <Link target="_blank" href={kunMoyuMoe.domain.forum}>
                      <User
                        avatarProps={{
                          src: '/sooner/琥珀.webp',
                          classNames: {
                            base: 'bg-transparent'
                          }
                        }}
                        description={`来自 ${kunMoyuMoe.titleShort} 用户自行发布的下载资源`}
                        name={`${kunMoyuMoe.titleShort} 社区下载资源`}
                      />
                    </Link>
                  </CardHeader>
                  <CardBody className={GROUP_BODY_CLASS}>
                    {community.map((res) => renderResourceCard(res))}
                  </CardBody>
                </Card>
              )}

              {section !== 'patch' &&
                official.length === 0 &&
                community.length === 0 && (
                  <KunNull
                    message={`本游戏暂无 ${RESOURCE_SECTION_MAP[section]}`}
                  />
                )}
            </div>
          </Tab>
        )
      })}
    </Tabs>
  )
}
