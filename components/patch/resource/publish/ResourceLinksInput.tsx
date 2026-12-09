'use client'

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { Controller, useFieldArray } from 'react-hook-form'
import { Input } from '@heroui/input'
import { Button } from '@heroui/button'
import { Card, CardBody } from '@heroui/card'
import { Chip } from '@heroui/chip'
import { Select, SelectItem } from '@heroui/select'
import { Divider } from '@heroui/divider'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { SUPPORTED_RESOURCE_LINK_MAP, storageTypes } from '~/constants/resource'
import {
  applyStorageSwitch,
  getDefaultLinkStorage,
  getDisabledStorageKeys
} from '~/utils/resourceFormRules'
import { useCloudreveShareSizeLookup } from '~/hooks/useCloudreveShareSizeLookup'
import { parseResourceLink } from '~/utils/resourceLink'
import { FileUploadContainer } from '../upload/FileUploadContainer'
import { useUserStore } from '~/store/userStore'
import { resourceFieldClassNames } from './formClassNames'
import type { ControlType, ErrorType, SetValueType, WatchType } from '../share'

interface ResourceLinksInputProps {
  control: ControlType
  errors: ErrorType
  setValue: SetValueType
  watch: WatchType
  section: string
  setUploadingResource: Dispatch<SetStateAction<boolean>>
  /** 补链入口：把这条链接的地址栏滚动定位并高亮。 */
  focusLinkId?: number
}

export const createEmptyResourceLink = (section: string, role: number) => ({
  storage: getDefaultLinkStorage(section, role),
  hash: '',
  content: '',
  size: '',
  code: '',
  password: ''
})

export const ResourceLinksInput = ({
  control,
  errors,
  setValue,
  watch,
  section,
  setUploadingResource,
  focusLinkId
}: ResourceLinksInputProps) => {
  const userRole = useUserStore((state) => state.user.role)
  // keyName 避开领域 id：fieldArray 生成的行键放在 __fieldKey，绝不覆盖
  // 链接的领域 ID（既有 ID 原样回传、新槽位不带 ID）。
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'links',
    keyName: '__fieldKey'
  })
  const links = watch('links') || []

  useEffect(() => {
    if (!fields.length) {
      append(createEmptyResourceLink(section, userRole))
    }
  }, [append, fields.length, section, userRole])

  // 补链：等表单渲染后把目标链接的卡片滚动到视口中央。
  useEffect(() => {
    if (focusLinkId === undefined) {
      return
    }
    const timer = window.setTimeout(() => {
      document
        .getElementById(`resource-edit-link-${focusLinkId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [focusLinkId])

  const { triggerLookup, abortRow } = useCloudreveShareSizeLookup()
  const fieldsRef = useRef(fields)
  fieldsRef.current = fields
  const linksRef = useRef(links)
  linksRef.current = links

  const syncRowField = (
    index: number,
    patch: Partial<{ storage: string; content: string; size: string }>
  ) => {
    if (!linksRef.current[index]) return
    linksRef.current = linksRef.current.map((item, i) =>
      i === index ? { ...item, ...patch } : item
    )
  }

  const getRowSnapshot = (rowKey: string) => {
    const currentIndex = fieldsRef.current.findIndex(
      (item) => item.__fieldKey === rowKey
    )
    if (currentIndex < 0) return null
    const row = linksRef.current[currentIndex]
    if (!row) return null
    return {
      storage: row.storage ?? '',
      content: row.content ?? '',
      size: row.size ?? ''
    }
  }

  const handleFetchTouchGalSize = (rowKey: string) => {
    void triggerLookup({
      rowKey,
      getSnapshot: () => getRowSnapshot(rowKey),
      onSuccess: (formattedSize) => {
        const currentIndex = fieldsRef.current.findIndex(
          (item) => item.__fieldKey === rowKey
        )
        if (currentIndex < 0) return
        syncRowField(currentIndex, { size: formattedSize })
        setValue(`links.${currentIndex}.size`, formattedSize, {
          shouldValidate: true
        })
      }
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-lg font-medium">资源链接</h3>
          <p className="select-none text-sm text-default-500">
            每条资源链接都拥有独立的存储类型、大小、提取码和解压码
          </p>
        </div>

        <Button
          variant="flat"
          startContent={<Plus className="size-4" />}
          onPress={() => append(createEmptyResourceLink(section, userRole))}
        >
          添加链接
        </Button>
      </div>

      {fields.map((field, index) => {
        const rowKey = field.__fieldKey
        const currentLink = links[index]
        const currentStorage =
          currentLink?.storage || getDefaultLinkStorage(section, userRole)
        const existingLinkId =
          typeof currentLink?.id === 'number' ? currentLink.id : null
        const focused =
          existingLinkId !== null && existingLinkId === focusLinkId

        return (
          <Card
            key={rowKey}
            id={
              existingLinkId !== null
                ? `resource-edit-link-${existingLinkId}`
                : undefined
            }
            className={
              focused
                ? 'border border-primary ring-2 ring-primary ring-offset-2 ring-offset-background'
                : 'border border-default-200'
            }
          >
            <CardBody className="space-y-4">
              <div className="flex items-center justify-between">
                <Chip color="primary" variant="flat">
                  链接 #{index + 1}
                  {focused ? '（补链：修改下面的地址）' : ''}
                </Chip>

                <Button
                  isIconOnly
                  variant="light"
                  color="danger"
                  isDisabled={fields.length === 1}
                  onPress={() => {
                    abortRow(rowKey)
                    remove(index)
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>

              <Controller
                name={`links.${index}.storage`}
                control={control}
                render={({ field }) => (
                  <Select
                    label="存储类型"
                    classNames={resourceFieldClassNames}
                    selectedKeys={field.value ? [field.value] : []}
                    onSelectionChange={(key) => {
                      const value = Array.from(key).join('')
                      field.onChange(value)
                      const switched = applyStorageSwitch(
                        {
                          storage: field.value,
                          content: links[index]?.content ?? '',
                          hash: links[index]?.hash ?? '',
                          size: links[index]?.size ?? '',
                          code: links[index]?.code ?? '',
                          password: links[index]?.password ?? '',
                          ...(links[index]?.uploadId
                            ? { uploadId: links[index].uploadId as string }
                            : {})
                        },
                        value
                      )
                      syncRowField(index, {
                        storage: switched.storage,
                        content: switched.content
                      })
                      if (switched.storage !== 'touchgal') {
                        abortRow(rowKey)
                      }
                      setValue(`links.${index}.hash`, switched.hash, {
                        shouldValidate: true
                      })
                      setValue(`links.${index}.uploadId`, switched.uploadId, {
                        shouldValidate: true
                      })
                      setValue(`links.${index}.content`, switched.content, {
                        shouldValidate: true
                      })
                    }}
                    disabledKeys={getDisabledStorageKeys(section, userRole)}
                    isInvalid={!!errors.links?.[index]?.storage}
                    errorMessage={errors.links?.[index]?.storage?.message}
                  >
                    {storageTypes.map((type) => (
                      <SelectItem key={type.value} textValue={type.label}>
                        <div className="flex flex-col">
                          <span className="text">{type.label}</span>
                          <span className="select-none text-small text-default-500">
                            {type.description}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </Select>
                )}
              />

              {currentStorage === 's3' && (
                <FileUploadContainer
                  onSuccess={(storage, uploadId, hash, size) => {
                    setValue(`links.${index}.storage`, storage, {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.uploadId`, uploadId, {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.hash`, hash, {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.content`, '', {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.size`, size, {
                      shouldValidate: true
                    })
                  }}
                  handleRemoveFile={() => {
                    setValue(`links.${index}.uploadId`, undefined, {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.hash`, '', {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.content`, '', {
                      shouldValidate: true
                    })
                    setValue(`links.${index}.size`, '', {
                      shouldValidate: true
                    })
                  }}
                  setUploadingResource={setUploadingResource}
                />
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Controller
                  name={`links.${index}.content`}
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      isRequired={currentStorage !== 's3'}
                      label="资源链接"
                      classNames={resourceFieldClassNames}
                      placeholder={
                        currentStorage === 's3'
                          ? '提交后由系统生成链接'
                          : `请输入${SUPPORTED_RESOURCE_LINK_MAP[currentStorage]}`
                      }
                      isReadOnly={currentStorage === 's3'}
                      isInvalid={!!errors.links?.[index]?.content}
                      errorMessage={errors.links?.[index]?.content?.message}
                      onChange={(e) => {
                        syncRowField(index, { content: e.target.value })
                        field.onChange(e)
                      }}
                      onBlur={() => {
                        field.onBlur()
                        handleFetchTouchGalSize(rowKey)
                      }}
                      onPaste={(e) => {
                        if (currentStorage === 's3') {
                          return
                        }
                        const pasted = e.clipboardData.getData('text')
                        if (!pasted.trim()) {
                          return
                        }
                        const { url, code } = parseResourceLink(pasted)
                        if (url !== pasted.trim() || code) {
                          e.preventDefault()
                          syncRowField(index, { content: url })
                          field.onChange(url)
                          if (code) {
                            setValue(`links.${index}.code`, code, {
                              shouldValidate: true
                            })
                            toast.success('已自动识别并填入提取码')
                          }
                        }
                      }}
                    />
                  )}
                />

                <Controller
                  name={`links.${index}.size`}
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      onChange={(e) => {
                        syncRowField(index, { size: e.target.value })
                        field.onChange(e)
                      }}
                      isRequired
                      label="大小 (MB 或 GB)"
                      classNames={resourceFieldClassNames}
                      placeholder="请输入资源大小，例如 1.024 GB"
                      isDisabled={currentStorage === 's3'}
                      isInvalid={!!errors.links?.[index]?.size}
                      errorMessage={errors.links?.[index]?.size?.message}
                    />
                  )}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Controller
                  name={`links.${index}.code`}
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      label="提取码"
                      classNames={resourceFieldClassNames}
                      placeholder="如果资源需要提取码，请填写"
                      isInvalid={!!errors.links?.[index]?.code}
                      errorMessage={errors.links?.[index]?.code?.message}
                    />
                  )}
                />

                <Controller
                  name={`links.${index}.password`}
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      label="解压码"
                      classNames={resourceFieldClassNames}
                      placeholder="如果资源需要解压码，请填写"
                      isInvalid={!!errors.links?.[index]?.password}
                      errorMessage={errors.links?.[index]?.password?.message}
                      endContent={
                        <Button
                          className="h-7 min-w-12 px-3 text-xs"
                          size="sm"
                          variant="flat"
                          onPress={() => field.onChange('otoame')}
                        >
                          otoame
                        </Button>
                      }
                    />
                  )}
                />
              </div>

              {index !== fields.length - 1 && <Divider />}
            </CardBody>
          </Card>
        )
      })}
    </div>
  )
}
