'use client'

import { useEffect, useRef, useState } from 'react'
import localforage from 'localforage'
import { Card, CardBody, CardHeader, Input } from '@heroui/react'
import { useCreatePatchStore } from '~/store/editStore'
import { ClearCreatePatchDraftButton } from './ClearCreatePatchDraftButton'
import { VNDBInput } from './VNDBInput'
import { VNDBRelationInput } from './VNDBRelationInput'
import { AliasInput } from './AliasInput'
import { BannerImage } from './BannerImage'
import { PublishButton } from './PublishButton'
import { PatchIntroduction } from './PatchIntroduction'
import { GalleryInput } from './GalleryInput'
import { ContentLimit } from './ContentLimit'
import { DuplicateCheckButton } from './DuplicateCheckButton'
import { BatchTag } from '../components/BatchTag'
import { BangumiInput } from '../components/BangumiInput'
import { SteamInput } from '../components/SteamInput'
import { ReleaseDateInput } from '../components/ReleaseDateInput'
import { applySteamOfficialUrlFallback } from '~/utils/externalIds'
import { useSoftDuplicateConfirmation } from '~/hooks/useSoftDuplicateConfirmation'
import { ExternalIdConfirmation } from '../components/ExternalIdConfirmation'
import { ExternalDataResidualWarning } from '../components/ExternalDataResidualWarning'
import { CREATE_GALLERY_WATERMARK_KEY } from '~/utils/createGalleryDraft'
import type { CreatePatchRequestData } from '~/store/editStore'

export const CreatePatch = () => {
  const { data, setData, resetData } = useCreatePatchStore()
  const [draftResetKey, setDraftResetKey] = useState(0)
  const [watermark, setWatermark] = useState(false)
  const watermarkValue = useRef(false)
  const watermarkGeneration = useRef(0)
  const watermarkManuallyChanged = useRef(false)
  const watermarkRestore = useRef<Promise<void> | null>(null)
  const [errors, setErrors] = useState<
    Partial<Record<keyof CreatePatchRequestData, string>>
  >({})

  useEffect(() => {
    const generation = watermarkGeneration.current
    let cancelled = false
    watermarkRestore.current = (async () => {
      let restored = false
      try {
        const stored = await localforage.getItem<boolean>(
          CREATE_GALLERY_WATERMARK_KEY
        )
        if (typeof stored === 'boolean') restored = stored
      } catch (error) {
        console.error('Failed to restore gallery watermark option:', error)
      }
      // A late read cannot replace a manual choice or a cleared draft.
      if (
        cancelled ||
        generation !== watermarkGeneration.current ||
        watermarkManuallyChanged.current
      ) {
        return
      }
      watermarkValue.current = restored
      setWatermark(restored)
    })()
    return () => {
      cancelled = true
    }
  }, [draftResetKey])

  const handleWatermarkChange = async (value: boolean) => {
    watermarkManuallyChanged.current = true
    watermarkValue.current = value
    setWatermark(value)
    try {
      await localforage.setItem(CREATE_GALLERY_WATERMARK_KEY, value)
    } catch (error) {
      console.error('Failed to save gallery watermark option:', error)
    }
  }

  const resolveWatermark = async () => {
    if (!watermarkManuallyChanged.current) await watermarkRestore.current
    return watermarkValue.current
  }

  const handleDraftCleared = () => {
    watermarkGeneration.current += 1
    watermarkValue.current = false
    watermarkManuallyChanged.current = false
    watermarkRestore.current = null
    setWatermark(false)
    setErrors({})
    setDraftResetKey((key) => key + 1)
  }
  const confirmation = useSoftDuplicateConfirmation(
    data,
    (isDuplicate, duplicateConfirmedKey) =>
      setData((current) => ({
        ...current,
        isDuplicate,
        duplicateConfirmedKey
      })),
    { resetKey: draftResetKey }
  )
  const markFetched = (
    source: 'vndb' | 'bangumi' | 'steam',
    id?: string,
    relationId?: string
  ) => {
    confirmation.clearBlockedFetch(source, relationId)
    setData((current) => ({
      ...current,
      fetchedExternalIds: {
        ...current.fetchedExternalIds,
        [`${source}Id`]: id ?? current[`${source}Id`],
        ...(relationId ? { vndbRelationId: relationId } : {})
      }
    }))
  }

  return (
    <form className="w-full max-w-5xl py-4 mx-auto">
      <Card className="w-full">
        <CardHeader className="flex gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl shrink-0">创建新游戏</h1>
              <DuplicateCheckButton key={draftResetKey} />
              <ClearCreatePatchDraftButton
                resetData={resetData}
                onCleared={handleDraftCleared}
              />
            </div>

            <p className="mt-2">
              VNDB ID、Bangumi ID 和 Steam ID 可以由不同版本、FD
              或合集共用；与已收录条目重复时，请先勾选确认，再获取资料和发布。Release
              ID 不可重复。
            </p>
          </div>
        </CardHeader>
        <CardBody className="mt-4 space-y-12">
          <ExternalIdConfirmation
            result={confirmation.result}
            error={confirmation.error}
            confirmed={confirmation.confirmed}
            unconfirmedFields={confirmation.unconfirmedFields}
            blockedFetches={confirmation.blockedFetches}
            onChange={confirmation.setConfirmed}
          />
          <VNDBInput
            key={`vndb-${draftResetKey}`}
            data={data}
            setData={setData}
            errors={errors.vndbId}
            beforeExternalFetch={confirmation.beforeFetch}
            onExternalFetched={markFetched}
          />
          <VNDBRelationInput
            key={`release-${draftResetKey}`}
            data={data}
            setData={setData}
            errors={errors.vndbRelationId}
            beforeExternalFetch={confirmation.beforeFetch}
            onExternalFetched={markFetched}
          />
          <BangumiInput
            key={`bangumi-${draftResetKey}`}
            data={data}
            setData={setData}
            errors={errors.bangumiId}
            beforeExternalFetch={confirmation.beforeFetch}
            onExternalFetched={markFetched}
          />
          <SteamInput
            key={`steam-${draftResetKey}`}
            data={data}
            setData={setData}
            errors={errors.steamId}
            beforeExternalFetch={confirmation.beforeFetch}
            onExternalFetched={markFetched}
          />
          <ExternalDataResidualWarning
            data={data}
            fetched={data.fetchedExternalIds ?? {}}
          >
            <ClearCreatePatchDraftButton
              resetData={resetData}
              onCleared={handleDraftCleared}
            />
          </ExternalDataResidualWarning>
          <div className="space-y-2">
            <h2 className="text-xl">游戏名称 (必须)</h2>
            <Input
              isRequired
              variant="underlined"
              labelPlacement="outside"
              placeholder="输入游戏名称, 这会作为游戏的标题"
              value={data.name}
              onChange={(e) => setData({ ...data, name: e.target.value })}
              isInvalid={!!errors.name}
              errorMessage={errors.name}
            />
          </div>

          <BannerImage key={`banner-${draftResetKey}`} errors={errors.banner} />

          <PatchIntroduction
            key={`intro-${draftResetKey}`}
            errors={errors.introduction}
          />

          <GalleryInput
            key={`gallery-${draftResetKey}`}
            watermark={watermark}
            onWatermarkChange={handleWatermarkChange}
          />

          <AliasInput errors={errors.alias} />

          <div className="space-y-2">
            <h2 className="text-xl">官方链接 (可选)</h2>
            <Input
              placeholder="输入 Steam 商店链接或官方网站链接"
              value={applySteamOfficialUrlFallback(
                data.officialUrl,
                data.steamId
              )}
              onChange={(e) =>
                setData({ ...data, officialUrl: e.target.value })
              }
              isInvalid={!!errors.officialUrl}
              errorMessage={errors.officialUrl}
            />
          </div>

          <ReleaseDateInput
            date={data.released}
            setDate={(date) => {
              setData({ ...data, released: date })
            }}
            errors={errors.released}
          />

          <BatchTag
            data={data}
            saveTag={(tag) =>
              setData({
                ...data,
                tag
              })
            }
            errors={errors.tag}
          />

          <ContentLimit errors={errors.contentLimit} />

          <PublishButton
            key={`publish-${draftResetKey}`}
            setErrors={setErrors}
            watermark={watermark}
            resolveWatermark={resolveWatermark}
          />
        </CardBody>
      </Card>
    </form>
  )
}
