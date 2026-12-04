'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

import { Button } from '~/components/dashboard/ui/button'
import { Input } from '~/components/dashboard/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '~/components/dashboard/ui/select'
import { Textarea } from '~/components/dashboard/ui/textarea'
import {
  EditableLinkFields,
  FieldHint,
  fieldErrorDomId,
  fieldMessage,
  type EditableDraft,
  type FieldError
} from '~/components/dashboard/workspace/WorkspaceResourceEditor'
import { WorkspaceMultiSelect } from '~/components/dashboard/workspace/WorkspaceMultiSelect'
import { WorkspaceUserProvider } from '~/components/dashboard/workspace/WorkspaceUserContext'
import {
  canSelectChineseSupportType,
  getAllowedPlatformsBySectionAndTypes,
  normalizeTypesBySection,
  RESOURCE_SECTION_MAP,
  SUPPORTED_LANGUAGE,
  SUPPORTED_LANGUAGE_MAP,
  SUPPORTED_PLATFORM_MAP,
  SUPPORTED_RESOURCE_SECTION,
  type ResourceSection
} from '~/constants/resource'
import {
  applyTypeChange,
  getChineseSupportOptions,
  getDefaultLinkStorage,
  getResourceTypeGroups,
  isChineseSupportType,
  splitTypesByChineseSupport
} from '~/utils/resourceFormRules'
import { kunFetchPut } from '~/utils/kunFetch'
import { patchResourceStableEditFormSchema } from '~/validations/patch'
import { workspaceValidationFeedback } from '~/validations/workspaceFeedback'
import type { AdminResource } from '~/types/api/admin'
import type { PatchResourceStableUpdateResponse } from '~/types/api/patch'

interface Draft {
  name: string
  section: ResourceSection
  note: string
  type: string[]
  language: string[]
  platform: string[]
  links: EditableDraft[]
}

const fieldClass = 'min-w-0 max-w-full break-all [overflow-wrap:anywhere]'

const toSection = (value: string): ResourceSection =>
  SUPPORTED_RESOURCE_SECTION.includes(value as ResourceSection)
    ? (value as ResourceSection)
    : 'galgame'

export const draftFromResource = (resource: AdminResource): Draft => ({
  name: resource.name,
  section: toSection(resource.section),
  note: resource.note,
  type: [...resource.type],
  language: [...resource.language],
  platform: [...resource.platform],
  links: resource.links.map((link) => ({
    key: `link-${link.id}`,
    protected: false,
    id: link.id,
    storage: link.storage,
    content: link.content ?? '',
    code: link.code ?? '',
    password: link.password ?? '',
    hash: link.hash ?? '',
    size: link.size
  }))
})

const requestBody = (resource: AdminResource, draft: Draft) => ({
  resourceId: resource.id,
  patchId: resource.patchId,
  baseLinks: resource.baseLinks ?? [],
  name: draft.name,
  section: draft.section,
  note: draft.note,
  type: draft.type,
  language: draft.language,
  platform: draft.platform,
  links: draft.links.map((link) => ({
    ...(link.id ? { id: link.id } : {}),
    storage: link.storage,
    content: link.content,
    code: link.code,
    password: link.password,
    hash: link.hash,
    size: link.size,
    ...(link.uploadId ? { uploadId: link.uploadId } : {})
  }))
})

/** Server response is definite only when it names this resource and its links. */
const isDefiniteSave = (
  response: unknown,
  resourceId: number
): response is PatchResourceStableUpdateResponse => {
  if (!response || typeof response !== 'object') return false
  const body = response as { id?: unknown; links?: unknown }
  return body.id === resourceId && Array.isArray(body.links)
}

/** Truthful post-commit notice when link check or cache refresh did not finish cleanly. */
export const describePostSaveNotice = (
  response: PatchResourceStableUpdateResponse
): string | null => {
  const linkCheckIssue = Boolean(
    response.linkChecks?.some((check) => check.outcome !== 'observed')
  )
  const cacheFailed = response.cacheRefreshed === false
  if (cacheFailed && linkCheckIssue) {
    return '修改已保存，无需重复保存；页面缓存刷新失败，且部分链接自动检测未完成或已过期，前台展示和链接状态将稍后更新。'
  }
  if (cacheFailed) {
    return '修改已保存，无需重复保存；但页面缓存刷新失败，前台展示可能稍后更新。'
  }
  if (linkCheckIssue) {
    return '保存成功；部分链接的自动检测未完成或结果已过期，状态将稍后更新。'
  }
  return null
}

const validationControlId = (
  prefix: string,
  path: string,
  draft: Draft,
  message = ''
): string => {
  if (path === 'name') return `${prefix}-name`
  if (path === 'section') return `${prefix}-section`
  if (path === 'note') return `${prefix}-note`
  if (path === 'type') {
    if (
      message.includes('请选择中文支持情况') &&
      draft.section === 'galgame' &&
      canSelectChineseSupportType(draft.type)
    ) {
      return `${prefix}-chinese`
    }
    return `${prefix}-type`
  }
  if (path === 'language') return `${prefix}-language`
  if (path === 'platform') return `${prefix}-platform`
  const match = /^links\.(\d+)\.(\w+)$/.exec(path)
  if (match) {
    return `workspace-link-${match[1]}-${match[2]}`
  }
  return fieldErrorDomId(path)
}

export interface ResourceEditFormState {
  dirty: boolean
  saving: boolean
  uploading: boolean
}

/**
 * Shared console editor. The admin update preserves link version checks,
 * uploader notifications and audit records. Saving keeps the resource status.
 */
export function ResourceEditForm({
  resource,
  reviewerId,
  reviewerRole,
  onSaved,
  onCancel,
  onStateChange,
  disabled = false,
  confirmDiscardExternally = false,
  successMessage = '修改已保存，资源仍待审核',
  saveHint = '保存后仍待审核，上传者会收到修改通知',
  focusLinkId,
  isPhone = false
}: {
  isPhone?: boolean
  focusLinkId?: number
  resource: AdminResource
  reviewerId: number
  reviewerRole: number
  onSaved: (response: PatchResourceStableUpdateResponse) => void
  onCancel: () => void
  onStateChange?: (state: ResourceEditFormState) => void
  /** Locks edits and submissions while the parent loads a replacement snapshot. */
  disabled?: boolean
  /** When true, parent dialog owns unsaved-change confirmation (e.g. AlertDialog). */
  confirmDiscardExternally?: boolean
  successMessage?: string
  saveHint?: string
}) {
  const controlPrefix = useId()
  const [draft, setDraft] = useState<Draft>(() => draftFromResource(resource))
  const [initial] = useState(() =>
    JSON.stringify(requestBody(resource, draftFromResource(resource)))
  )
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const locked = disabled || saving
  const [uploadingKeys, setUploadingKeys] = useState<ReadonlySet<string>>(
    new Set()
  )
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  // Set by a failed validation; the next render scrolls its message into view
  // because the field may sit below the visible part of the form.
  const scrollToError = useRef('')
  const formRef = useRef<HTMLDivElement>(null)
  const mountedRef = useRef(true)
  const savingRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (focusLinkId === undefined) return
    const target = formRef.current?.querySelector<HTMLElement>(
      `[data-resource-link-id="${focusLinkId}"]`
    )
    target?.scrollIntoView?.({ block: 'center' })
    target?.focus({ preventScroll: true })
  }, [focusLinkId])

  useEffect(() => {
    const path = scrollToError.current
    if (!path) return
    scrollToError.current = ''
    const message =
      fieldErrors.find((item) => item.path === path)?.message ?? ''
    const errorNode = document.getElementById(fieldErrorDomId(path))
    errorNode?.scrollIntoView?.({ block: 'center' })
    const control = document.getElementById(
      validationControlId(controlPrefix, path, draft, message)
    )
    control?.focus?.()
  }, [controlPrefix, draft, fieldErrors])

  const uploading = uploadingKeys.size > 0
  const dirty = JSON.stringify(requestBody(resource, draft)) !== initial

  useEffect(() => {
    setConfirmDiscard(false)
  }, [draft, dirty])

  useEffect(() => {
    onStateChange?.({ dirty, saving, uploading })
  }, [dirty, saving, uploading, onStateChange])
  const role = reviewerRole
  const section = draft.section
  const typeGroups = getResourceTypeGroups(section)
  const { chineseSupport: selectedChineseSupport } = splitTypesByChineseSupport(
    draft.type
  )
  const typeState = applyTypeChange(section, draft.type, draft.platform)
  const chineseSupportSelectable =
    section === 'galgame' && typeState.chineseSupportSelectable
  const typeMessage = fieldMessage(fieldErrors, 'type')

  const clear = (...paths: string[]) =>
    setFieldErrors((current) => {
      const next = current.filter((item) => !paths.includes(item.path))
      return next.length === current.length ? current : next
    })

  const patchLink = (
    key: string,
    patch: (link: EditableDraft) => EditableDraft
  ) =>
    setDraft((current) => ({
      ...current,
      links: current.links.map((link) =>
        link.key === key ? patch(link) : link
      )
    }))

  const setUploadingFor = (key: string, active: boolean) =>
    setUploadingKeys((current) => {
      const next = new Set(current)
      if (active) next.add(key)
      else next.delete(key)
      return next
    })

  const setTypes = (types: string[]) => {
    clear('type', 'platform')
    const applied = applyTypeChange(section, types, draft.platform)
    setDraft({ ...draft, type: applied.types, platform: applied.platforms })
  }

  const save = async () => {
    if (savingRef.current || locked || uploading) return
    if (!resource.baseLinks) {
      setError('链接版本信息缺失，请刷新后再编辑')
      return
    }
    const body = requestBody(resource, draft)
    const parsed = patchResourceStableEditFormSchema.safeParse(body)
    if (!parsed.success) {
      const fields = workspaceValidationFeedback(parsed.error).fields
      scrollToError.current = fields[0]?.path ?? ''
      setFieldErrors(fields)
      return
    }
    setFieldErrors([])
    setError('')
    savingRef.current = true
    setSaving(true)
    try {
      const response = await kunFetchPut<
        PatchResourceStableUpdateResponse | string
      >('/admin/resource', body)
      if (!mountedRef.current) return
      if (typeof response === 'string') {
        // Drafts survive every failure, including a version conflict.
        setError(response || '保存失败，请稍后重试')
        toast.error(response || '保存失败，请稍后重试')
        return
      }
      if (!isDefiniteSave(response, resource.id)) {
        setError('没有确认这次保存是否已经写入，请刷新核对后再操作')
        return
      }
      const postSaveNotice = describePostSaveNotice(response)
      if (postSaveNotice) {
        toast(postSaveNotice)
      } else {
        toast.success(successMessage)
      }
      onSaved(response)
    } catch {
      if (!mountedRef.current) return
      const message = '网络错误，保存结果未知，请核对最新内容后再决定是否重试'
      setError(message)
      toast.error(message)
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
    }
  }

  return (
    <WorkspaceUserProvider
      user={{ id: reviewerId, name: '', role: reviewerRole }}
    >
      <div
        ref={formRef}
        aria-busy={locked}
        className={
          isPhone ? 'flex flex-col gap-3' : 'flex h-full min-h-0 flex-col gap-3'
        }
      >
        {/* On phones the page scrolls as a whole, so the form is not boxed. */}
        <div
          className={
            isPhone
              ? 'rounded-md border p-3'
              : 'min-h-0 flex-1 overflow-y-auto rounded-md border p-3'
          }
        >
          <div className="grid min-w-0 gap-3">
            <label className="grid gap-1 text-sm">
              名称
              <Input
                id={`${controlPrefix}-name`}
                aria-label="资源名称"
                className={fieldClass}
                value={draft.name}
                maxLength={300}
                disabled={locked}
                aria-invalid={
                  fieldMessage(fieldErrors, 'name') ? true : undefined
                }
                aria-describedby={
                  fieldMessage(fieldErrors, 'name')
                    ? fieldErrorDomId('name')
                    : undefined
                }
                onChange={(event) => {
                  clear('name')
                  setDraft({ ...draft, name: event.target.value })
                }}
              />
              <FieldHint
                id={fieldErrorDomId('name')}
                message={fieldMessage(fieldErrors, 'name')}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1 text-sm">
                <span>分区</span>
                <Select
                  value={section}
                  disabled={locked}
                  onValueChange={(value) => {
                    clear('section', 'type', 'platform')
                    const next = toSection(value)
                    const applied = applyTypeChange(
                      next,
                      normalizeTypesBySection(next, draft.type),
                      draft.platform
                    )
                    setDraft({
                      ...draft,
                      section: next,
                      type: applied.types,
                      platform: applied.platforms
                    })
                  }}
                >
                  <SelectTrigger
                    id={`${controlPrefix}-section`}
                    aria-label="资源分区"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_RESOURCE_SECTION.map((value) => (
                      <SelectItem key={value} value={value}>
                        {RESOURCE_SECTION_MAP[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <WorkspaceMultiSelect
                id={`${controlPrefix}-type`}
                label="类型"
                triggerLabel="资源类型"
                required
                disabled={locked}
                aria-invalid={typeMessage ? true : undefined}
                aria-describedby={
                  typeMessage ? fieldErrorDomId('type') : undefined
                }
                groups={section === 'galgame' ? typeGroups : undefined}
                options={
                  section === 'galgame'
                    ? undefined
                    : typeGroups.flatMap((group) => group.options)
                }
                selected={draft.type.filter(
                  (type) => !isChineseSupportType(type)
                )}
                onChange={(values) =>
                  setTypes([...values, ...selectedChineseSupport])
                }
              />
              {section === 'galgame' ? (
                <WorkspaceMultiSelect
                  id={`${controlPrefix}-chinese`}
                  label="中文支持"
                  triggerLabel="中文支持"
                  required={typeState.chineseSupportRequired}
                  disabled={locked || !chineseSupportSelectable}
                  aria-describedby={
                    typeMessage ? fieldErrorDomId('type') : undefined
                  }
                  options={getChineseSupportOptions(section)}
                  selected={
                    chineseSupportSelectable ? selectedChineseSupport : []
                  }
                  onChange={(values) =>
                    setTypes([
                      ...draft.type.filter(
                        (type) => !isChineseSupportType(type)
                      ),
                      ...values
                    ])
                  }
                />
              ) : null}
              <WorkspaceMultiSelect
                id={`${controlPrefix}-language`}
                label="语言"
                triggerLabel="资源语言"
                required
                disabled={locked}
                aria-invalid={Boolean(fieldMessage(fieldErrors, 'language'))}
                aria-describedby={
                  fieldMessage(fieldErrors, 'language')
                    ? fieldErrorDomId('language')
                    : undefined
                }
                options={SUPPORTED_LANGUAGE.map((value) => ({
                  value,
                  label: SUPPORTED_LANGUAGE_MAP[value] ?? value
                }))}
                selected={draft.language}
                onChange={(language) => {
                  clear('language')
                  setDraft({ ...draft, language })
                }}
              />
              <WorkspaceMultiSelect
                id={`${controlPrefix}-platform`}
                label="平台"
                triggerLabel="资源平台"
                required
                disabled={locked}
                aria-invalid={Boolean(fieldMessage(fieldErrors, 'platform'))}
                aria-describedby={
                  fieldMessage(fieldErrors, 'platform')
                    ? fieldErrorDomId('platform')
                    : undefined
                }
                options={getAllowedPlatformsBySectionAndTypes(
                  section,
                  draft.type
                ).map((value) => ({
                  value,
                  label: SUPPORTED_PLATFORM_MAP[value] ?? value
                }))}
                selected={draft.platform}
                onChange={(platform) => {
                  clear('platform')
                  setDraft({ ...draft, platform })
                }}
              />
            </div>
            <FieldHint id={fieldErrorDomId('type')} message={typeMessage} />
            <FieldHint
              id={fieldErrorDomId('language')}
              message={fieldMessage(fieldErrors, 'language')}
            />
            <FieldHint
              id={fieldErrorDomId('platform')}
              message={fieldMessage(fieldErrors, 'platform')}
            />
            <label className="grid gap-1 text-sm">
              备注
              <Textarea
                id={`${controlPrefix}-note`}
                aria-label="资源备注"
                className={fieldClass}
                value={draft.note}
                rows={4}
                disabled={locked}
                aria-invalid={
                  fieldMessage(fieldErrors, 'note') ? true : undefined
                }
                aria-describedby={
                  fieldMessage(fieldErrors, 'note')
                    ? fieldErrorDomId('note')
                    : undefined
                }
                onChange={(event) => {
                  clear('note')
                  setDraft({ ...draft, note: event.target.value })
                }}
              />
              <FieldHint
                id={fieldErrorDomId('note')}
                message={fieldMessage(fieldErrors, 'note')}
              />
            </label>
            {draft.links.map((link, index) => (
              <section
                key={link.key}
                data-resource-link-id={link.id}
                tabIndex={-1}
                aria-label={`链接 #${index + 1}`}
                className="grid min-w-0 gap-2 rounded-md border p-3 focus:outline-2 focus:outline-ring"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-medium">链接 #{index + 1}</h4>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`移除链接 #${index + 1}`}
                    disabled={locked || draft.links.length <= 1}
                    onClick={() => {
                      setUploadingFor(link.key, false)
                      clear('links')
                      setDraft({
                        ...draft,
                        links: draft.links.filter(
                          (item) => item.key !== link.key
                        )
                      })
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <EditableLinkFields
                  link={link}
                  index={index}
                  errors={fieldErrors}
                  disabled={locked}
                  role={role}
                  section={section}
                  canEdit
                  sessionEpoch={0}
                  uploadActive={uploadingKeys.has(link.key)}
                  onUploadingChange={(active) =>
                    setUploadingFor(link.key, active)
                  }
                  onClear={clear}
                  onPatch={(patch) => patchLink(link.key, patch)}
                />
              </section>
            ))}
            <FieldHint
              id={fieldErrorDomId('links')}
              message={fieldMessage(fieldErrors, 'links')}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={locked || draft.links.length >= 10}
              onClick={() => {
                clear('links')
                setDraft({
                  ...draft,
                  links: [
                    ...draft.links,
                    {
                      key: `new-${Date.now()}-${draft.links.length}`,
                      protected: false,
                      storage: getDefaultLinkStorage(section, role),
                      content: '',
                      code: '',
                      password: '',
                      hash: '',
                      size: ''
                    }
                  ]
                })
              }}
            >
              <Plus aria-hidden />
              添加链接
            </Button>
          </div>
        </div>
        {fieldErrors.length > 0 ? (
          <p role="alert" className="text-sm break-all text-destructive">
            {fieldErrors.map((item) => item.message).join('；')}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm break-all text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              disabled={!dirty || locked || uploading}
              onClick={() => void save()}
            >
              {saving ? '正在保存…' : uploading ? '正在上传…' : '保存修改'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                !confirmDiscardExternally && confirmDiscard
                  ? 'destructive'
                  : 'outline'
              }
              disabled={saving}
              onClick={() => {
                if (!confirmDiscardExternally && dirty && !confirmDiscard) {
                  setConfirmDiscard(true)
                  return
                }
                onCancel()
              }}
            >
              {!confirmDiscardExternally && confirmDiscard
                ? '确认放弃修改'
                : '取消'}
            </Button>
          </div>
          {saveHint ? (
            <span className="min-w-0 flex-1 text-xs leading-5 break-words text-muted-foreground sm:text-right">
              {saveHint}
            </span>
          ) : null}
        </div>
      </div>
    </WorkspaceUserProvider>
  )
}
